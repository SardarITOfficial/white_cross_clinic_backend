import AppError from "../../shared/utils/AppError.js";
import logger from "../../shared/logger/logger.js";
import * as gateway from "./paymentGateway.js";
import * as repository from "./paymentRepository.js";
import { toRefundStatus } from "./refundService.js";
import type { GatewayEvent } from "./paymentTypes.js";

/** Applies the event and returns the related local payment id. */
const applyEvent = async (event: GatewayEvent): Promise<string | null> => {
  if (event.kind === "intent") {
    const payment = await repository.findByIntentId(event.intent.id);
    // Failing makes Stripe retry, in case the payment is not saved yet.
    if (!payment) throw new AppError("Payment not found", 404);

    switch (event.type) {
      case "payment_intent.succeeded":
        await repository.markSucceeded(payment, event.intent.chargeId);
        break;
      case "payment_intent.processing":
        await repository.markProcessing(payment.id);
        break;
      case "payment_intent.payment_failed":
        await repository.markNotPaid(payment, "failed");
        break;
      case "payment_intent.canceled":
        await repository.markNotPaid(payment, "cancelled");
        break;
    }
    return payment.id;
  }

  if (event.kind === "refund") {
    const { id, localRefundId, status } = event.refund;
    const refund = await repository.findRefundForEvent(localRefundId, id);
    if (!refund) {
      logger.warn({ stripeRefundId: id }, "Webhook refund has no local record");
      return null;
    }
    await repository.applyRefundStatus(refund.id, toRefundStatus(status), id);
    return refund.paymentId;
  }

  return null;
};

export const handleWebhook = async (body: Buffer, signature: string) => {
  const event = gateway.parseWebhookEvent(body, signature);
  const existing = await repository.findWebhookEvent(event.id);
  if (existing?.processingStatus === "processed") return;

  try {
    const paymentId = await applyEvent(event);
    await repository.saveWebhookEvent(
      event.id,
      event.type,
      "processed",
      paymentId,
    );
  } catch (error) {
    await repository.saveWebhookEvent(event.id, event.type, "failed", null);
    throw error;
  }
};