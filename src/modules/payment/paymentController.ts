import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as paymentService from "./paymentService.js";
import * as refundService from "./refundService.js";
import * as webhookService from "./webhookService.js";
import type { ListQuery } from "./paymentTypes.js";

type Handler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

const currentUser = (req: Request): AuthenticatedUser => {
  if (!req.user) {
    throw new AppError("Unauthorized", 401);
  }
  return req.user;
};

const toBoundedInt = (value: unknown, fallback: number, max: number): number =>
  Math.min(
    Math.max(parseInt(String(value ?? fallback), 10) || fallback, 1),
    max,
  );

const listQuery = (req: Request): ListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
  status:
    typeof req.query.status === "string" && req.query.status.trim()
      ? req.query.status.trim()
      : undefined,
});

const handle =
  (
    status: number,
    message: string,
    action: (req: Request) => Promise<unknown>,
  ): Handler =>
  async (req, res, next) => {
    try {
      sendResponse(res, status, true, message, await action(req));
    } catch (error) {
      next(error);
    }
  };

const sendIntent =
  (action: (req: Request) => ReturnType<typeof paymentService.createIntent>): Handler =>
  async (req, res, next) => {
    try {
      const { created, ...data } = await action(req);
      sendResponse(res, created ? 201 : 200, true, "Payment is ready", data);
    } catch (error) {
      next(error);
    }
  };

const paramId = (req: Request): string => req.params.id as string;

export const createIntent = sendIntent((req) =>
  paymentService.createIntent(req.body.orderId as string, currentUser(req)),
);

export const retryPayment = sendIntent((req) =>
  paymentService.retryPayment(paramId(req), currentUser(req)),
);

export const listPayments = handle(200, "Payments fetched successfully", (req) =>
  paymentService.listPayments(listQuery(req)),
);

export const getPayment = handle(200, "Payment fetched successfully", (req) =>
  paymentService.getPayment(paramId(req), currentUser(req)),
);

export const getOrderPayments = handle(
  200,
  "Order payments fetched successfully",
  (req) =>
    paymentService.getOrderPayments(
      req.params.orderId as string,
      currentUser(req),
    ),
);

export const createRefund = handle(201, "Refund created successfully", (req) =>
  refundService.createRefund(req.body, {
    staffId: currentUser(req).id,
    ipAddress: req.ip,
  }),
);

export const listRefunds = handle(200, "Refunds fetched successfully", (req) =>
  refundService.listRefunds(listQuery(req)),
);

export const getRefund = handle(200, "Refund fetched successfully", (req) =>
  refundService.getRefund(paramId(req)),
);

export const getPaymentRefunds = handle(
  200,
  "Payment refunds fetched successfully",
  (req) => refundService.getPaymentRefunds(paramId(req)),
);

export const stripeWebhook: Handler = async (req, res, next) => {
  try {
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string" || !Buffer.isBuffer(req.body)) {
      throw new AppError("Invalid webhook request", 400);
    }
    await webhookService.handleWebhook(req.body, signature);
    sendResponse(res, 200, true, "Webhook received");
  } catch (error) {
    next(error);
  }
};
