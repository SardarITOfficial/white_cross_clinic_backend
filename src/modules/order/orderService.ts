import crypto from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import { assertUuid } from "../../shared/utils/serviceHelpers.js";
import { buildAuditEntry, type AuditActor } from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as orderRepository from "./orderRepository.js";
import { ORDER_STATUSES } from "./orderTypes.js";
import type {
  CheckoutLine,
  CheckoutRequest,
  NewOrderItem,
  OrderListQuery,
  OrderStatisticsQuery,
  OrderStatusValue,
} from "./orderTypes.js";

const TRANSITIONS: Record<OrderStatusValue, readonly OrderStatusValue[]> = {
  pending: ["processing", "cancelled"],
  processing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

type Money = { toString(): string };

const toCents = (value: Money): number =>
  Math.round(Number(value.toString()) * 100);

const toOrderView = <
  T extends {
    subtotal: Money;
    discountAmount: Money;
    taxAmount: Money;
    totalAmount: Money;
  },
>(
  order: T,
) => ({
  ...order,
  subtotal: Number(order.subtotal),
  discountAmount: Number(order.discountAmount),
  taxAmount: Number(order.taxAmount),
  totalAmount: Number(order.totalAmount),
});

const toItemView = <T extends { unitPrice: Money; subtotal: Money }>(
  item: T,
) => ({
  ...item,
  unitPrice: Number(item.unitPrice),
  subtotal: Number(item.subtotal),
});

const toOrderItem = (line: CheckoutLine): NewOrderItem => {
  const source = line.medicalTest ?? line.package;
  if (!source || !line.isAvailable) {
    throw new AppError(
      "Some cart items are no longer available. Remove them and try again",
      409,
    );
  }
  const unitCents = toCents(source.price);
  return {
    medicalTestId: line.medicalTest?.id ?? null,
    packageId: line.package?.id ?? null,
    itemName: source.name,
    itemCode: line.medicalTest?.testCode ?? line.package?.packageCode ?? "",
    unitPrice: unitCents / 100,
    quantity: line.quantity,
    subtotal: (unitCents * line.quantity) / 100,
  };
};

const createOrderNumber = (): string => {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `ORD-${date}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
};

const parseDate = (value: string): Date => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !DATE_PATTERN.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError("Dates must be valid and use YYYY-MM-DD", 400);
  }
  return date;
};

const buildWhere = (
  query: OrderStatisticsQuery & { status?: string | undefined },
): Prisma.OrderWhereInput => {
  const where: Prisma.OrderWhereInput = {};

  if (query.status) {
    if (!ORDER_STATUSES.includes(query.status as OrderStatusValue)) {
      throw new AppError("Invalid order status", 400);
    }
    where.orderStatus = query.status as OrderStatusValue;
  }

  const from = query.dateFrom ? parseDate(query.dateFrom) : null;
  const to = query.dateTo ? parseDate(query.dateTo) : null;
  if (from && to && from > to) {
    throw new AppError("dateFrom cannot be after dateTo", 400);
  }
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      // dateTo is inclusive (UTC day).
      ...(to ? { lt: new Date(to.getTime() + DAY_MS) } : {}),
    };
  }
  return where;
};

const paginate = async (
  where: Prisma.OrderWhereInput,
  page: number,
  limit: number,
) => {
  const [orders, total] = await Promise.all([
    orderRepository.listOrders(where, (page - 1) * limit, limit),
    orderRepository.countOrders(where),
  ]);
  return {
    items: orders.map(toOrderView),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

/** Another patient's order is reported as not found. */
const getAccessibleOrder = async (id: string, user: AuthenticatedUser) => {
  assertUuid(id);
  const order = await orderRepository.findOrderById(id);
  if (!order || (user.kind === "patient" && order.patientId !== user.id)) {
    throw new AppError("Order not found", 404);
  }
  return order;
};

export const checkout = async (patientId: string, data: CheckoutRequest) => {
  const emptyCart = () => new AppError("Cart is empty", 400);

  const order = await orderRepository.checkout(patientId, (lines) => {
    if (lines.length === 0) throw emptyCart();

    const items = lines.map(toOrderItem);
    const subtotal =
      items.reduce((sum, item) => sum + Math.round(item.subtotal * 100), 0) /
      100;

    return {
      ...data,
      orderNumber: createOrderNumber(),
      subtotal,
      totalAmount: subtotal,
      items,
    };
  });
  if (!order) throw emptyCart();

  return { ...toOrderView(order), items: order.items.map(toItemView) };
};

export const getOrder = async (id: string, user: AuthenticatedUser) => {
  const order = await getAccessibleOrder(id, user);
  return { ...toOrderView(order), items: order.items.map(toItemView) };
};

export const getOrderItems = async (id: string, user: AuthenticatedUser) =>
  (await getAccessibleOrder(id, user)).items.map(toItemView);

export const listMyOrders = async (
  patientId: string,
  query: OrderListQuery,
) => paginate({ ...buildWhere(query), patientId }, query.page, query.limit);

export const listOrders = async (query: OrderListQuery) =>
  paginate(buildWhere(query), query.page, query.limit);

export const updateStatus = async (
  id: string,
  status: OrderStatusValue,
  actor: AuditActor,
) => {
  assertUuid(id);
  const order = await orderRepository.findOrderById(id);
  if (!order) {
    throw new AppError("Order not found", 404);
  }

  const current = order.orderStatus as OrderStatusValue;
  if (!TRANSITIONS[current].includes(status)) {
    throw new AppError(
      `Cannot change order status from ${current} to ${status}`,
      409,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "order",
    entityId: id,
    oldValues: { orderStatus: current },
    newValues: { orderStatus: status },
  });
  if (!(await orderRepository.updateStatus(id, current, status, audit))) {
    throw new AppError("Order status was changed by another request", 409);
  }
  return { id, orderStatus: status };
};

export const getStatistics = async (query: OrderStatisticsQuery) => {
  const where = buildWhere(query);
  const [groups, paid] = await Promise.all([
    orderRepository.countByStatus(where),
    orderRepository.sumPaidTotal(where),
  ]);

  const byStatus: Record<OrderStatusValue, number> = {
    pending: 0,
    processing: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const group of groups) {
    byStatus[group.orderStatus as OrderStatusValue] = group._count._all;
  }

  return {
    totalOrders: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
    byStatus,
    totalRevenue: Number(paid._sum.totalAmount ?? 0),
  };
};
