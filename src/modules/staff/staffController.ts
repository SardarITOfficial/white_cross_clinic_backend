import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AccountStatus } from "../../../generated/prisma/client.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as staffService from "./staffService.js";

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

export const listStaff: Handler = async (req, res, next) => {
  try {
    const result = await staffService.listStaff({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 20, 50),
      search: optionalString(req.query.search),
      status: optionalString(req.query.status),
      role: optionalString(req.query.role),
    });
    sendResponse(res, 200, true, "Staff fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getStaff: Handler = async (req, res, next) => {
  try {
    const staff = await staffService.getStaff(req.params.id as string);
    sendResponse(res, 200, true, "Staff fetched successfully", staff);
  } catch (error) {
    next(error);
  }
};

export const createStaff: Handler = async (req, res, next) => {
  try {
    const staff = await staffService.createStaff(req.body, actorOf(req));
    sendResponse(res, 201, true, "Staff created successfully", staff);
  } catch (error) {
    next(error);
  }
};

export const updateStaff: Handler = async (req, res, next) => {
  try {
    const staff = await staffService.updateStaff(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Staff updated successfully", staff);
  } catch (error) {
    next(error);
  }
};

export const changeStatus: Handler = async (req, res, next) => {
  try {
    const result = await staffService.changeStatus(
      req.params.id as string,
      req.body.status as AccountStatus,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Staff status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const changeRoles: Handler = async (req, res, next) => {
  try {
    const staff = await staffService.changeRoles(
      req.params.id as string,
      req.body.roles as string[],
      actorOf(req),
    );
    sendResponse(res, 200, true, "Staff roles updated successfully", staff);
  } catch (error) {
    next(error);
  }
};

export const deleteStaff: Handler = async (req, res, next) => {
  try {
    await staffService.deleteStaff(req.params.id as string, actorOf(req));
    sendResponse(res, 200, true, "Staff removed successfully");
  } catch (error) {
    next(error);
  }
};