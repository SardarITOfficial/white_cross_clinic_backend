import { randomUUID } from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import { assertUuid } from "../../shared/utils/serviceHelpers.js";
import { buildAuditEntry } from "../../shared/utils/audit.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import * as gateway from "./paymentGateway.js";
import * as repository from "./paymentRepository.js";
import { toMinorUnits } from "./currency.js";
import { assertStatus, toAmountView, toPage } from "./paymentHelpers.js";
import { REFUND_STATUSES } from "./paymentTypes.js";
import type {
  CreateRefundRequest,
  ListQuery,
  RefundStatusValue,
} from "./paymentTypes.js";

export const toRefundStatus = (status: string | null): RefundStatusValue => {
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "pending";
};

export const createRefund = async (
  body: CreateRefundRequest,
  actor: AuditActor,
) => {
  const payment = await repository.findPaymentById(body.paymentId);
  if (!payment) throw new AppError("Payment not found", 404);

  const { paymentIntentId, currency } = payment;
  if (payment.status !== "succeeded" || !paymentIntentId) {
    throw new AppError("Only successful payments can be refunded", 409);
  }

  const factor = toMinorUnits(1, currency);
  const total = toMinorUnits(Number(payment.amount), currency);
  const refundId = randomUUID();

  const pending = await repository.createPendingRefund(
    payment.id,
    (reserved) => {
      const used = reserved.reduce(
        (sum, value) => sum + toMinorUnits(value, currency),
        0,
      );
      const remaining = total - used;
      if (remaining <= 0) {
        throw new AppError("Payment has nothing left to refund", 409);
      }
      const requested =
        body.amount === undefined
          ? remaining
          : toMinorUnits(body.amount, currency);
      if (body.amount !== undefined && requested / factor !== body.amount) {
        throw new AppError("Invalid amount for this currency", 400);
      }
      if (requested > remaining) {
        throw new AppError("Refund exceeds the remaining amount", 409);
      }

      const amount = requested / factor;
      const reason = body.reason || null;
      return {
        data: {
          id: refundId,
          paymentId: payment.id,
          amount,
          reason,
          processedById: actor.staffId,
        },
        audit: buildAuditEntry(actor, {
          action: "refund.create",
          entityType: "Refund",
          entityId: refundId,
          newValues: { paymentId: payment.id, amount, reason },
        }),
      };
    },
  );

  let result;
  try {
    result = await gateway.createRefund({
      paymentIntentId,
      amount: toMinorUnits(Number(pending.amount), currency),
      refundId,
    });
  } catch (error) {
    // Unknown outcomes stay pending so the amount cannot be refunded twice.
    if (!(error instanceof gateway.GatewayError) || error.definitive) {
      await repository.applyRefundStatus(refundId, "failed");
    }
    throw error;
  }

  return toAmountView(
    await repository.applyRefundStatus(
      refundId,
      toRefundStatus(result.status),
      result.id,
    ),
  );
};

export const listRefunds = async (query: ListQuery) => {
  assertStatus(query.status, REFUND_STATUSES);
  const where: Prisma.RefundWhereInput = query.status
    ? { status: query.status as RefundStatusValue }
    : {};
  const [rows, total] = await Promise.all([
    repository.listRefunds(where, (query.page - 1) * query.limit, query.limit),
    repository.countRefunds(where),
  ]);
  return toPage(rows.map(toAmountView), query.page, query.limit, total);
};

export const getRefund = async (id: string) => {
  assertUuid(id);
  const refund = await repository.findRefundById(id);
  if (!refund) throw new AppError("Refund not found", 404);
  return toAmountView(refund);
};

export const getPaymentRefunds = async (paymentId: string) => {
  assertUuid(paymentId);
  if (!(await repository.findPaymentById(paymentId))) {
    throw new AppError("Payment not found", 404);
  }
  return (await repository.findPaymentRefunds(paymentId)).map(toAmountView);
};