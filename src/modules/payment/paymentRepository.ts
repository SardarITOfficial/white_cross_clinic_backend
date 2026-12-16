import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  NewPaymentData,
  PaymentStatusValue,
  RefundStatusValue,
} from "./paymentTypes.js";

const paymentSelect = {
  id: true,
  orderId: true,
  patientId: true,
  paymentGateway: true,
  transactionId: true,
  paymentIntentId: true,
  amount: true,
  currency: true,
  status: true,
  paymentMethod: true,
  paidAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PaymentSelect;

const refundSelect = {
  id: true,
  paymentId: true,
  refundTransactionId: true,
  amount: true,
  reason: true,
  status: true,
  processedById: true,
  refundedAt: true,
  createdAt: true,
} satisfies Prisma.RefundSelect;

export const findOrder = (id: string) =>
  db.order.findUnique({
    where: { id },
    select: {
      id: true,
      orderNumber: true,
      patientId: true,
      totalAmount: true,
      orderStatus: true,
      paymentStatus: true,
    },
  });

export const findPaymentById = (id: string) =>
  db.payment.findUnique({ where: { id }, select: paymentSelect });

export const findByIntentId = (paymentIntentId: string) =>
  db.payment.findUnique({ where: { paymentIntentId }, select: paymentSelect });

export const findLatestOpenPayment = (orderId: string) =>
  db.payment.findFirst({
    where: { orderId, status: { in: ["pending", "processing", "failed"] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: paymentSelect,
  });

export const countOrderPayments = (orderId: string) =>
  db.payment.count({ where: { orderId } });

export const createPayment = (data: NewPaymentData) =>
  db.payment.create({ data, select: paymentSelect });

export const reopenPayment = (id: string, orderId: string) =>
  db.$transaction(async (tx) => {
    await tx.order.updateMany({
      where: { id: orderId, paymentStatus: "failed" },
      data: { paymentStatus: "pending" },
    });
    return tx.payment.update({
      where: { id },
      data: { status: "pending" },
      select: paymentSelect,
    });
  });

export const setPaymentStatus = (id: string, status: PaymentStatusValue) =>
  db.payment.updateMany({
    where: { id, status: { not: "succeeded" } },
    data: { status },
  });

export const listPayments = (
  where: Prisma.PaymentWhereInput,
  skip: number,
  take: number,
) =>
  db.payment.findMany({
    where,
    skip,
    take,
    select: paymentSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

export const countPayments = (where: Prisma.PaymentWhereInput) =>
  db.payment.count({ where });

export const findOrderPayments = (orderId: string) =>
  db.payment.findMany({
    where: { orderId },
    select: paymentSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

/* Refunds */

export const findRefundById = (id: string) =>
  db.refund.findUnique({ where: { id }, select: refundSelect });

export const listRefunds = (
  where: Prisma.RefundWhereInput,
  skip: number,
  take: number,
) =>
  db.refund.findMany({
    where,
    skip,
    take,
    select: refundSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

export const countRefunds = (where: Prisma.RefundWhereInput) =>
  db.refund.count({ where });

export const findPaymentRefunds = (paymentId: string) =>
  db.refund.findMany({
    where: { paymentId },
    select: refundSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

/**
 * Locks the payment row, then lets buildRefund validate against the amount
 * already refunded or in progress. Anything it throws rolls back.
 */
export const createPendingRefund = (
  paymentId: string,
  buildRefund: (reserved: number[]) => {
    data: Prisma.RefundUncheckedCreateInput;
    audit: Prisma.AuditLogUncheckedCreateInput;
  },
) =>
  db.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: paymentId },
      data: { updatedAt: new Date() },
      select: { id: true },
    });
    const rows = await tx.refund.findMany({
      where: { paymentId, status: { in: ["pending", "succeeded"] } },
      select: { amount: true },
    });
    const { data, audit } = buildRefund(rows.map((row) => Number(row.amount)));
    const refund = await tx.refund.create({ data, select: refundSelect });
    await tx.auditLog.create({ data: audit });
    return refund;
  });

export const findRefundForEvent = (
  localId: string | null,
  refundTransactionId: string,
) =>
  db.refund.findFirst({
    where: {
      OR: [...(localId ? [{ id: localId }] : []), { refundTransactionId }],
    },
    select: refundSelect,
  });

/** Updates the refund and recalculates the order's payment status. */
export const applyRefundStatus = (
  id: string,
  status: RefundStatusValue,
  refundTransactionId?: string,
) =>
  db.$transaction(async (tx) => {
    const current = await tx.refund.findUniqueOrThrow({
      where: { id },
      select: {
        refundedAt: true,
        status: true,
        payment: { select: { id: true, orderId: true, amount: true } },
      },
    });
    // A late "pending" event must not undo a final result.
    const next =
      status === "pending" && current.status !== "pending"
        ? current.status
        : status;

    const refund = await tx.refund.update({
      where: { id },
      data: {
        status: next,
        refundedAt:
          next === "succeeded" ? (current.refundedAt ?? new Date()) : null,
        ...(refundTransactionId ? { refundTransactionId } : {}),
      },
      select: refundSelect,
    });

    const sum = await tx.refund.aggregate({
      where: { paymentId: current.payment.id, status: "succeeded" },
      _sum: { amount: true },
    });
    const refunded = Number(sum._sum.amount ?? 0);
    await tx.order.update({
      where: { id: current.payment.orderId },
      data: {
        paymentStatus:
          refunded <= 0
            ? "paid"
            : refunded >= Number(current.payment.amount)
              ? "refunded"
              : "partially_refunded",
      },
    });
    return refund;
  });

/* Webhooks */

export const findWebhookEvent = (eventId: string) =>
  db.paymentWebhookEvent.findUnique({
    where: { eventId },
    select: { processingStatus: true },
  });

export const saveWebhookEvent = (
  eventId: string,
  eventType: string,
  processingStatus: "processed" | "failed",
  paymentId: string | null,
) => {
  const data = {
    processingStatus,
    paymentId,
    processedAt: processingStatus === "processed" ? new Date() : null,
  };
  return db.paymentWebhookEvent.upsert({
    where: { eventId },
    create: { eventId, eventType, ...data },
    update: data,
  });
};

export const markSucceeded = (
  payment: { id: string; orderId: string },
  chargeId: string | null,
) =>
  db.$transaction(async (tx) => {
    await tx.payment.updateMany({
      where: { id: payment.id, status: { not: "succeeded" } },
      data: { status: "succeeded", transactionId: chargeId, paidAt: new Date() },
    });
    await tx.order.updateMany({
      where: { id: payment.orderId, paymentStatus: { in: ["pending", "failed"] } },
      data: { paymentStatus: "paid" },
    });
  });

export const markNotPaid = (
  payment: { id: string; orderId: string },
  status: "failed" | "cancelled",
) =>
  db.$transaction(async (tx) => {
    const result = await tx.payment.updateMany({
      where: { id: payment.id, status: { notIn: ["succeeded", "cancelled"] } },
      data: { status },
    });
    if (status === "failed" && result.count > 0) {
      await tx.order.updateMany({
        where: { id: payment.orderId, paymentStatus: "pending" },
        data: { paymentStatus: "failed" },
      });
    }
  });

export const markProcessing = (id: string) =>
  db.payment.updateMany({
    where: { id, status: { in: ["pending", "failed"] } },
    data: { status: "processing" },
  });
