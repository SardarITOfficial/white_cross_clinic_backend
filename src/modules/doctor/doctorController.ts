import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AccountStatus } from "../../../generated/prisma/client.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as doctorService from "./doctorService.js";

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

export const listDoctors: Handler = async (req, res, next) => {
  try {
    const result = await doctorService.listDoctors(
      {
        page: toBoundedInt(req.query.page, 1, 1_000_000),
        limit: toBoundedInt(req.query.limit, 20, 50),
        search: optionalString(req.query.search),
        status: optionalString(req.query.status),
      },
      currentUser(req),
    );
    sendResponse(res, 200, true, "Doctors fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getDoctor: Handler = async (req, res, next) => {
  try {
    const doctor = await doctorService.getDoctor(
      req.params.id as string,
      currentUser(req),
    );
    sendResponse(res, 200, true, "Doctor fetched successfully", doctor);
  } catch (error) {
    next(error);
  }
};

export const createDoctor: Handler = async (req, res, next) => {
  try {
    const doctor = await doctorService.createDoctor(req.body, actorOf(req));
    sendResponse(res, 201, true, "Doctor created successfully", doctor);
  } catch (error) {
    next(error);
  }
};

export const updateDoctor: Handler = async (req, res, next) => {
  try {
    const doctor = await doctorService.updateDoctor(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Doctor updated successfully", doctor);
  } catch (error) {
    next(error);
  }
};

export const changeStatus: Handler = async (req, res, next) => {
  try {
    const result = await doctorService.changeStatus(
      req.params.id as string,
      req.body.status as AccountStatus,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Doctor status updated successfully", result);
  } catch (error) {
    next(error);
  }
};