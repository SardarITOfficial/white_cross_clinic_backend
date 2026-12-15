import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as categoryService from "./categoryService.js";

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

export const listCategories: Handler = async (_req, res, next) => {
  try {
    const categories = await categoryService.listCategories();
    sendResponse(res, 200, true, "Categories fetched successfully", categories);
  } catch (error) {
    next(error);
  }
};

export const getCategoryTree: Handler = async (_req, res, next) => {
  try {
    const tree = await categoryService.getCategoryTree();
    sendResponse(res, 200, true, "Category tree fetched successfully", tree);
  } catch (error) {
    next(error);
  }
};

export const getCategory: Handler = async (req, res, next) => {
  try {
    const category = await categoryService.getCategory(req.params.id as string);
    sendResponse(res, 200, true, "Category fetched successfully", category);
  } catch (error) {
    next(error);
  }
};

export const getChildren: Handler = async (req, res, next) => {
  try {
    const children = await categoryService.getChildren(req.params.id as string);
    sendResponse(res, 200, true, "Subcategories fetched successfully", children);
  } catch (error) {
    next(error);
  }
};

export const createCategory: Handler = async (req, res, next) => {
  try {
    const category = await categoryService.createCategory(
      req.body,
      actorOf(req),
    );
    sendResponse(res, 201, true, "Category created successfully", category);
  } catch (error) {
    next(error);
  }
};

export const updateCategory: Handler = async (req, res, next) => {
  try {
    const category = await categoryService.updateCategory(
      req.params.id as string,
      req.body,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Category updated successfully", category);
  } catch (error) {
    next(error);
  }
};

export const changeCategoryStatus: Handler = async (req, res, next) => {
  try {
    const result = await categoryService.changeCategoryStatus(
      req.params.id as string,
      req.body.isActive as boolean,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Category status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const reorderCategory: Handler = async (req, res, next) => {
  try {
    const result = await categoryService.reorderCategory(
      req.params.id as string,
      req.body.sortOrder as number,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Category order updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const deleteCategory: Handler = async (req, res, next) => {
  try {
    await categoryService.deleteCategory(req.params.id as string, actorOf(req));
    sendResponse(res, 200, true, "Category deleted successfully");
  } catch (error) {
    next(error);
  }
};