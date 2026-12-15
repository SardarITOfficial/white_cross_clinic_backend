import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as packageService from "./packageService.js";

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

export const listPackages: Handler = async (req, res, next) => {
  try {
    const result = await packageService.listPackages({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 20, 50),
      categoryId: optionalString(req.query.categoryId),
    });
    sendResponse(res, 200, true, "Packages fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getFeaturedPackages: Handler = async (req, res, next) => {
  try {
    const packages = await packageService.getFeaturedPackages(
      toBoundedInt(req.query.limit, 12, 50),
    );
    sendResponse(res, 200, true, "Featured packages fetched successfully", packages);
  } catch (error) {
    next(error);
  }
};

export const searchPackages: Handler = async (req, res, next) => {
  try {
    const result = await packageService.searchPackages({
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

export const getPackage: Handler = async (req, res, next) => {
  try {
    const pkg = await packageService.getPackage(req.params.id as string);
    sendResponse(res, 200, true, "Package fetched successfully", pkg);
  } catch (error) {
    next(error);
  }
};

export const getPackageTests: Handler = async (req, res, next) => {
  try {
    const tests = await packageService.getPackageTests(req.params.id as string);
    sendResponse(res, 200, true, "Package tests fetched successfully", tests);
  } catch (error) {
    next(error);
  }
};

export const createPackage: Handler = async (req, res, next) => {
  try {
    const pkg = await packageService.createPackage(req.body, actorOf(req));
    sendResponse(res, 201, true, "Package created successfully", pkg);
  } catch (error) {
    next(error);
  }
};

export const updatePackage: Handler = async (req, res, next) => {
  try {
    const pkg = await packageService.updatePackage(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Package updated successfully", pkg);
  } catch (error) {
    next(error);
  }
};

export const changePackageStatus: Handler = async (req, res, next) => {
  try {
    const result = await packageService.changePackageStatus(
      req.params.id as string,
      req.body.isActive as boolean,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Package status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const replacePackageTests: Handler = async (req, res, next) => {
  try {
    const tests = await packageService.replacePackageTests(
      req.params.id as string,
      req.body.testIds as string[],
      actorOf(req),
    );
    sendResponse(res, 200, true, "Package tests updated successfully", tests);
  } catch (error) {
    next(error);
  }
};

export const deletePackage: Handler = async (req, res, next) => {
  try {
    await packageService.deletePackage(req.params.id as string, actorOf(req));
    sendResponse(res, 200, true, "Package deleted successfully");
  } catch (error) {
    next(error);
  }
};