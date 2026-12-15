import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as cartService from "./cartService.js";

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

export const getCart: Handler = async (req, res, next) => {
  try {
    const cart = await cartService.getCart(currentUser(req).id);
    sendResponse(res, 200, true, "Cart fetched successfully", cart);
  } catch (error) {
    next(error);
  }
};

export const getCartSummary: Handler = async (req, res, next) => {
  try {
    const summary = await cartService.getCartSummary(currentUser(req).id);
    sendResponse(res, 200, true, "Cart summary fetched successfully", summary);
  } catch (error) {
    next(error);
  }
};

export const addItem: Handler = async (req, res, next) => {
  try {
    const cart = await cartService.addItem(currentUser(req).id, req.body);
    sendResponse(res, 201, true, "Item added to cart successfully", cart);
  } catch (error) {
    next(error);
  }
};

export const updateItem: Handler = async (req, res, next) => {
  try {
    const cart = await cartService.updateItemQuantity(
      currentUser(req).id,
      req.params.id as string,
      req.body.quantity as number,
    );
    sendResponse(res, 200, true, "Cart item updated successfully", cart);
  } catch (error) {
    next(error);
  }
};

export const removeItem: Handler = async (req, res, next) => {
  try {
    await cartService.removeItem(currentUser(req).id, req.params.id as string);
    sendResponse(res, 200, true, "Cart item removed successfully");
  } catch (error) {
    next(error);
  }
};

export const clearCart: Handler = async (req, res, next) => {
  try {
    await cartService.clearCart(currentUser(req).id);
    sendResponse(res, 200, true, "Cart cleared successfully");
  } catch (error) {
    next(error);
  }
};