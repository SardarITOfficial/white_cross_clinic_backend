import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as medicalTestService from "./medicalTestService.js";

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

export const listTests: Handler = async (req, res, next) => {
  try {
    const result = await medicalTestService.listTests({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 20, 50),
      categoryId: optionalString(req.query.categoryId),
    });
    sendResponse(res, 200, true, "Medical tests fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getFeaturedTests: Handler = async (req, res, next) => {
  try {
    const tests = await medicalTestService.getFeaturedTests(
      toBoundedInt(req.query.limit, 12, 50),
    );
    sendResponse(res, 200, true, "Featured tests fetched successfully", tests);
  } catch (error) {
    next(error);
  }
};

export const listAlphabetical: Handler = async (req, res, next) => {
  try {
    const result = await medicalTestService.listAlphabetical({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 50, 100),
      letter: optionalString(req.query.letter),
    });
    sendResponse(res, 200, true, "Medical tests fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const searchTests: Handler = async (req, res, next) => {
  try {
    const result = await medicalTestService.searchTests({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 20, 50),
      q: optionalString(req.query.q),
      categoryId: optionalString(req.query.categoryId),
    });
    sendResponse(res, 200, true, "Search completed successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getTest: Handler = async (req, res, next) => {
  try {
    const test = await medicalTestService.getTest(req.params.id as string);
    sendResponse(res, 200, true, "Medical test fetched successfully", test);
  } catch (error) {
    next(error);
  }
};

export const createTest: Handler = async (req, res, next) => {
  try {
    const test = await medicalTestService.createTest(req.body, actorOf(req));
    sendResponse(res, 201, true, "Medical test created successfully", test);
  } catch (error) {
    next(error);
  }
};

export const updateTest: Handler = async (req, res, next) => {
  try {
    const test = await medicalTestService.updateTest(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Medical test updated successfully", test);
  } catch (error) {
    next(error);
  }
};

export const changeTestStatus: Handler = async (req, res, next) => {
  try {
    const result = await medicalTestService.changeTestStatus(
      req.params.id as string,
      req.body.isActive as boolean,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Medical test status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const deleteTest: Handler = async (req, res, next) => {
  try {
    await medicalTestService.deleteTest(req.params.id as string, actorOf(req));
    sendResponse(res, 200, true, "Medical test deleted successfully");
  } catch (error) {
    next(error);
  }
};