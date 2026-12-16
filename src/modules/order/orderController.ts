import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as orderService from "./orderService.js";
import type { OrderListQuery, OrderStatusValue } from "./orderTypes.js";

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

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const listQuery = (req: Request): OrderListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
  status: optionalString(req.query.status),
  dateFrom: optionalString(req.query.dateFrom),
  dateTo: optionalString(req.query.dateTo),
});

export const checkout: Handler = async (req, res, next) => {
  try {
    const order = await orderService.checkout(currentUser(req).id, req.body);
    sendResponse(res, 201, true, "Order created successfully", order);
  } catch (error) {
    next(error);
  }
};

export const getMyOrders: Handler = async (req, res, next) => {
  try {
    const result = await orderService.listMyOrders(
      currentUser(req).id,
      listQuery(req),
    );
    sendResponse(res, 200, true, "Orders fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const listOrders: Handler = async (req, res, next) => {
  try {
    const result = await orderService.listOrders(listQuery(req));
    sendResponse(res, 200, true, "Orders fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getStatistics: Handler = async (req, res, next) => {
  try {
    const statistics = await orderService.getStatistics({
      dateFrom: optionalString(req.query.dateFrom),
      dateTo: optionalString(req.query.dateTo),
    });
    sendResponse(res, 200, true, "Order statistics fetched successfully", statistics);
  } catch (error) {
    next(error);
  }
};

export const getOrder: Handler = async (req, res, next) => {
  try {
    const order = await orderService.getOrder(
      req.params.id as string,
      currentUser(req),
    );
    sendResponse(res, 200, true, "Order fetched successfully", order);
  } catch (error) {
    next(error);
  }
};

export const getOrderItems: Handler = async (req, res, next) => {
  try {
    const items = await orderService.getOrderItems(
      req.params.id as string,
      currentUser(req),
    );
    sendResponse(res, 200, true, "Order items fetched successfully", items);
  } catch (error) {
    next(error);
  }
};

export const updateStatus: Handler = async (req, res, next) => {
  try {
    const result = await orderService.updateStatus(
      req.params.id as string,
      req.body.status as OrderStatusValue,
      { staffId: currentUser(req).id, ipAddress: req.ip },
    );
    sendResponse(res, 200, true, "Order status updated successfully", result);
  } catch (error) {
    next(error);
  }
};
