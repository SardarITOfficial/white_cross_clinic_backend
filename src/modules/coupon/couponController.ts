import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as couponService from "./couponService.js";
import type { CouponListQuery, PageQuery } from "./couponTypes.js";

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

const actorOf = (req: Request): AuditActor => ({
  staffId: currentUser(req).id,
  ipAddress: req.ip,
});

const toBoundedInt = (value: unknown, fallback: number, max: number): number =>
  Math.min(
    Math.max(parseInt(String(value ?? fallback), 10) || fallback, 1),
    max,
  );

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const pageQueryOf = (req: Request): PageQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
});

const listQueryOf = (req: Request): CouponListQuery => ({
  ...pageQueryOf(req),
  status: optionalString(req.query.status),
  search: optionalString(req.query.search),
  dateFrom: optionalString(req.query.dateFrom),
  dateTo: optionalString(req.query.dateTo),
});

export const createCoupon: Handler = async (req, res, next) => {
  try {
    const coupon = await couponService.createCoupon(req.body, actorOf(req));
    sendResponse(res, 201, true, "Coupon created successfully", coupon);
  } catch (error) {
    next(error);
  }
};

export const listCoupons: Handler = async (req, res, next) => {
  try {
    const result = await couponService.listCoupons(listQueryOf(req));
    sendResponse(res, 200, true, "Coupons fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getCoupon: Handler = async (req, res, next) => {
  try {
    const coupon = await couponService.getCoupon(req.params.id as string);
    sendResponse(res, 200, true, "Coupon fetched successfully", coupon);
  } catch (error) {
    next(error);
  }
};

export const updateCoupon: Handler = async (req, res, next) => {
  try {
    const coupon = await couponService.updateCoupon(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Coupon updated successfully", coupon);
  } catch (error) {
    next(error);
  }
};

export const updateStatus: Handler = async (req, res, next) => {
  try {
    const result = await couponService.updateStatus(
      req.params.id as string,
      req.body.isActive as boolean,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Coupon status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const deleteCoupon: Handler = async (req, res, next) => {
  try {
    const result = await couponService.deleteCoupon(
      req.params.id as string,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Coupon deleted successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getUsages: Handler = async (req, res, next) => {
  try {
    const result = await couponService.getUsages(
      req.params.id as string,
      pageQueryOf(req),
    );
    sendResponse(res, 200, true, "Coupon usages fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const validateCoupon: Handler = async (req, res, next) => {
  try {
    const result = await couponService.validateCouponForPatient(
      currentUser(req).id,
      req.body.code as string,
      req.body.orderAmount as number,
    );
    sendResponse(res, 200, true, "Coupon checked successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getAvailable: Handler = async (req, res, next) => {
  try {
    const result = await couponService.listAvailable(
      currentUser(req).id,
      pageQueryOf(req),
    );
    sendResponse(res, 200, true, "Available coupons fetched successfully", result);
  } catch (error) {
    next(error);
  }
};