export const PAYMENT_STATUSES = [
  "pending",
  "processing",
  "succeeded",
  "failed",
  "cancelled",
] as const;

export const REFUND_STATUSES = ["pending", "succeeded", "failed"] as const;

export type PaymentStatusValue = (typeof PAYMENT_STATUSES)[number];
export type RefundStatusValue = (typeof REFUND_STATUSES)[number];

export interface CreateIntentRequest {
  orderId: string;
}

export interface CreateRefundRequest {
  paymentId: string;
  amount?: number | undefined;
  reason?: string | undefined;
}

export interface ListQuery {
  page: number;
  limit: number;
  status?: string | undefined;
}

export interface NewPaymentData {
  orderId: string;
  patientId: string;
  paymentIntentId: string;
  amount: number;
  currency: string;
}

export interface GatewayIntent {
  id: string;
  status: string;
  clientSecret: string | null;
  amount: number;
  currency: string;
  chargeId: string | null;
}

export interface GatewayRefund {
  id: string;
  status: string | null;
  paymentIntentId: string | null;
  localRefundId: string | null;
}

export type GatewayEvent = { id: string; type: string } & (
  | { kind: "intent"; intent: GatewayIntent }
  | { kind: "refund"; refund: GatewayRefund }
  | { kind: "other" }
);
