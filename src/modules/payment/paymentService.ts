import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
} from "../../shared/utils/serviceHelpers.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as gateway from "./paymentGateway.js";
import * as repository from "./paymentRepository.js";
import { getCurrency, toMinorUnits } from "./currency.js";
import { assertStatus, toAmountView, toPage } from "./paymentHelpers.js";
import { PAYMENT_STATUSES } from "./paymentTypes.js";
import type { ListQuery, PaymentStatusValue } from "./paymentTypes.js";

type OrderRecord = NonNullable<
  Awaited<ReturnType<typeof repository.findOrder>>
>;

const REUSABLE = [
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
];

const getOwnOrder = async (id: string, user: AuthenticatedUser) => {
  assertUuid(id);
  const order = await repository.findOrder(id);
  if (!order || (user.kind === "patient" && order.patientId !== user.id)) {
    throw new AppError("Order not found", 404);
  }
  return order;
};

const getOwnPayment = async (id: string, user: AuthenticatedUser) => {
  assertUuid(id);
  const payment = await repository.findPaymentById(id);
  if (!payment || (user.kind === "patient" && payment.patientId !== user.id)) {
    throw new AppError("Payment not found", 404);
  }
  return payment;
};

/** Reuses the order's open PaymentIntent when possible, else creates one. */
const startPayment = async (order: OrderRecord) => {
  if (order.orderStatus === "cancelled") {
    throw new AppError("Order is cancelled", 409);
  }
  if (order.paymentStatus !== "pending" && order.paymentStatus !== "failed") {
    throw new AppError("Order has already been paid", 409);
  }

  const total = Number(order.totalAmount);
  if (total <= 0) {
    throw new AppError("Order has nothing to pay", 400);
  }
  const currency = getCurrency();
  const amount = toMinorUnits(total, currency);

  const open = await repository.findLatestOpenPayment(order.id);
  if (open?.paymentIntentId) {
    const intent = await gateway.retrieveIntent(open.paymentIntentId);
    if (intent.status === "processing" || intent.status === "succeeded") {
      throw new AppError("A payment for this order is already in progress", 409);
    }
    if (REUSABLE.includes(intent.status)) {
      if (intent.amount === amount && intent.currency === currency) {
        const payment = await repository.reopenPayment(open.id, order.id);
        return {
          created: false,
          payment: toAmountView(payment),
          clientSecret: intent.clientSecret,
        };
      }
      await gateway.cancelIntent(intent.id);
    }
    await repository.setPaymentStatus(open.id, "cancelled");
  }

  // Concurrent requests see the same count and receive the same intent.
  const attempt = await repository.countOrderPayments(order.id);
  const intent = await gateway.createIntent(
    {
      amount,
      currency,
      metadata: { orderId: order.id, orderNumber: order.orderNumber },
    },
    `order-${order.id}-${attempt}-${amount}-${currency}`,
  );

  let payment;
  try {
    payment = await repository.createPayment({
      orderId: order.id,
      patientId: order.patientId,
      paymentIntentId: intent.id,
      amount: total,
      currency,
    });
  } catch (error) {
    if (!isDuplicateError(error)) throw error;
    payment = await repository.findByIntentId(intent.id);
    if (!payment) throw error;
  }
  return {
    created: true,
    payment: toAmountView(payment),
    clientSecret: intent.clientSecret,
  };
};

export const createIntent = async (
  orderId: string,
  user: AuthenticatedUser,
) => startPayment(await getOwnOrder(orderId, user));

export const retryPayment = async (id: string, user: AuthenticatedUser) => {
  const payment = await getOwnPayment(id, user);
  if (payment.status !== "failed" && payment.status !== "cancelled") {
    throw new AppError("Only failed or cancelled payments can be retried", 409);
  }
  return startPayment(await getOwnOrder(payment.orderId, user));
};

export const listPayments = async (query: ListQuery) => {
  assertStatus(query.status, PAYMENT_STATUSES);
  const where: Prisma.PaymentWhereInput = query.status
    ? { status: query.status as PaymentStatusValue }
    : {};
  const [rows, total] = await Promise.all([
    repository.listPayments(where, (query.page - 1) * query.limit, query.limit),
    repository.countPayments(where),
  ]);
  return toPage(rows.map(toAmountView), query.page, query.limit, total);
};

export const getPayment = async (id: string, user: AuthenticatedUser) =>
  toAmountView(await getOwnPayment(id, user));

export const getOrderPayments = async (
  orderId: string,
  user: AuthenticatedUser,
) => {
  await getOwnOrder(orderId, user);
  return (await repository.findOrderPayments(orderId)).map(toAmountView);
};
