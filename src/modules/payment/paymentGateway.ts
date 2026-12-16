import Stripe from "stripe";
import env from "../../config/env.js";
import logger from "../../shared/logger/logger.js";
import AppError from "../../shared/utils/AppError.js";
import type {
  GatewayEvent,
  GatewayIntent,
  GatewayRefund,
} from "./paymentTypes.js";

/** definitive = Stripe rejected the request, so nothing was created. */
export class GatewayError extends AppError {
  definitive: boolean;

  constructor(definitive: boolean) {
    super("Payment provider request failed", 502);
    this.definitive = definitive;
    Object.setPrototypeOf(this, GatewayError.prototype);
  }
}

let client: InstanceType<typeof Stripe> | undefined;

const stripe = () => {
  if (!env.stripeSecretKey) {
    throw new AppError("Payments are not configured", 503);
  }
  client ??= new Stripe(env.stripeSecretKey);
  return client;
};

// Stripe errors carry their own statusCode, so they must not reach errorHandler.
const call = async <T>(request: () => Promise<T>): Promise<T> => {
  try {
    return await request();
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "Stripe request failed");
    throw new GatewayError(
      error instanceof Stripe.errors.StripeInvalidRequestError ||
        error instanceof Stripe.errors.StripeCardError,
    );
  }
};

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : (value?.id ?? null);

const toIntent = (intent: {
  id: string;
  status: string;
  client_secret: string | null;
  amount: number;
  currency: string;
  latest_charge: string | { id: string } | null;
}): GatewayIntent => ({
  id: intent.id,
  status: intent.status,
  clientSecret: intent.client_secret,
  amount: intent.amount,
  currency: intent.currency,
  chargeId: idOf(intent.latest_charge),
});

const toRefund = (refund: {
  id: string;
  status: string | null;
  payment_intent: string | { id: string } | null;
  metadata: Record<string, string> | null;
}): GatewayRefund => ({
  id: refund.id,
  status: refund.status,
  paymentIntentId: idOf(refund.payment_intent),
  localRefundId: refund.metadata?.refundId ?? null,
});

export const createIntent = (
  data: {
    amount: number;
    currency: string;
    metadata: Record<string, string>;
  },
  idempotencyKey: string,
): Promise<GatewayIntent> =>
  call(async () =>
    toIntent(
      await stripe().paymentIntents.create(
        { ...data, automatic_payment_methods: { enabled: true } },
        { idempotencyKey },
      ),
    ),
  );

export const retrieveIntent = (id: string): Promise<GatewayIntent> =>
  call(async () => toIntent(await stripe().paymentIntents.retrieve(id)));

export const cancelIntent = (id: string): Promise<GatewayIntent> =>
  call(async () => toIntent(await stripe().paymentIntents.cancel(id)));

export const createRefund = (
  data: { paymentIntentId: string; amount: number; refundId: string },
): Promise<GatewayRefund> =>
  call(async () =>
    toRefund(
      await stripe().refunds.create(
        {
          payment_intent: data.paymentIntentId,
          amount: data.amount,
          metadata: { refundId: data.refundId },
        },
        { idempotencyKey: `refund-${data.refundId}` },
      ),
    ),
  );

export const parseWebhookEvent = (
  body: Buffer,
  signature: string,
): GatewayEvent => {
  if (!env.stripeWebhookSecret) {
    throw new AppError("Payments are not configured", 503);
  }
  const sdk = stripe();

  let event;
  try {
    event = sdk.webhooks.constructEvent(
      body,
      signature,
      env.stripeWebhookSecret,
    );
  } catch {
    throw new AppError("Invalid webhook signature", 400);
  }

  const base = { id: event.id, type: event.type };
  switch (event.type) {
    case "payment_intent.succeeded":
    case "payment_intent.processing":
    case "payment_intent.payment_failed":
    case "payment_intent.canceled":
      return { ...base, kind: "intent", intent: toIntent(event.data.object) };
    case "refund.created":
    case "refund.updated":
    case "refund.failed":
      return { ...base, kind: "refund", refund: toRefund(event.data.object) };
    default:
      return { ...base, kind: "other" };
  }
};
