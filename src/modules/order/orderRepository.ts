import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { PUBLIC_WHERE as PUBLIC_TEST_WHERE } from "../medicalTest/medicalTestRepository.js";
import { PUBLIC_WHERE as PUBLIC_PACKAGE_WHERE } from "../package/packageRepository.js";
import type {
  CheckoutLine,
  NewOrderData,
  OrderStatusValue,
} from "./orderTypes.js";

const orderFields = {
  id: true,
  orderNumber: true,
  patientId: true,
  bookingId: true,
  subtotal: true,
  discountAmount: true,
  taxAmount: true,
  totalAmount: true,
  paymentStatus: true,
  orderStatus: true,
  billingAddress: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrderSelect;

const itemSelect = {
  id: true,
  medicalTestId: true,
  packageId: true,
  itemName: true,
  itemCode: true,
  unitPrice: true,
  quantity: true,
  subtotal: true,
} satisfies Prisma.OrderItemSelect;

const detailSelect = {
  ...orderFields,
  items: { select: itemSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.OrderSelect;

const listSelect = {
  ...orderFields,
  patient: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.OrderSelect;

/**
 * Converts the active cart into an order in one transaction. Anything thrown by
 * buildOrder rolls back, leaving the cart active. Returns null without a cart.
 */
export const checkout = (
  patientId: string,
  buildOrder: (lines: CheckoutLine[]) => NewOrderData,
) =>
  db.$transaction(async (tx) => {
    const cart = await tx.cart.findFirst({
      where: { patientId, status: "active" },
      select: { id: true },
    });
    if (!cart) return null;

    // Claim the cart first so a concurrent checkout cannot use it too.
    const claimed = await tx.cart.updateMany({
      where: { id: cart.id, status: "active" },
      data: { status: "converted" },
    });
    if (claimed.count === 0) return null;

    const items = await tx.cartItem.findMany({
      where: { cartId: cart.id },
      select: {
        quantity: true,
        medicalTest: {
          select: { id: true, name: true, testCode: true, price: true },
        },
        package: {
          select: { id: true, name: true, packageCode: true, price: true },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });

    const testIds = items.flatMap((i) => (i.medicalTest ? [i.medicalTest.id] : []));
    const packageIds = items.flatMap((i) => (i.package ? [i.package.id] : []));

    const tests = await tx.medicalTest.findMany({
      where: { id: { in: testIds }, ...PUBLIC_TEST_WHERE },
      select: { id: true },
    });
    const packages = await tx.package.findMany({
      where: { id: { in: packageIds }, ...PUBLIC_PACKAGE_WHERE },
      select: { id: true },
    });
    const available = new Set([...tests, ...packages].map((row) => row.id));

    const {
      items: orderItems,
      billingAddress,
      notes,
      ...data
    } = buildOrder(
      items.map((item) => ({
        ...item,
        isAvailable: available.has(
          item.medicalTest?.id ?? item.package?.id ?? "",
        ),
      })),
    );

    return tx.order.create({
      data: {
        ...data,
        patientId,
        ...(notes ? { notes } : {}),
        ...(billingAddress
          ? { billingAddress: billingAddress as Prisma.InputJsonObject }
          : {}),
        items: { create: orderItems },
      },
      select: detailSelect,
    });
  });

export const findOrderById = (id: string) =>
  db.order.findUnique({ where: { id }, select: detailSelect });

export const listOrders = (
  where: Prisma.OrderWhereInput,
  skip: number,
  take: number,
) =>
  db.order.findMany({
    where,
    skip,
    take,
    select: listSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

export const countOrders = (where: Prisma.OrderWhereInput) =>
  db.order.count({ where });

/** Returns false when the status changed since it was read. */
export const updateStatus = (
  id: string,
  from: OrderStatusValue,
  to: OrderStatusValue,
  audit: Prisma.AuditLogUncheckedCreateInput,
): Promise<boolean> =>
  db.$transaction(async (tx) => {
    const result = await tx.order.updateMany({
      where: { id, orderStatus: from },
      data: { orderStatus: to },
    });
    if (result.count === 0) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });

export const countByStatus = (where: Prisma.OrderWhereInput) =>
  db.order.groupBy({ by: ["orderStatus"], where, _count: { _all: true } });

export const sumPaidTotal = (where: Prisma.OrderWhereInput) =>
  db.order.aggregate({
    where: { ...where, paymentStatus: "paid" },
    _sum: { totalAmount: true },
  });
