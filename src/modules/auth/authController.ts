import { Request, Response, NextFunction } from "express";
import * as authService from "./authService.js";
import sendResponse from "../../shared/utils/response.js";
import type { AccountKind } from "./authTypes.js";

type Handler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export const registerPatient: Handler = async (req, res, next) => {
  try {
    const patient = await authService.registerPatient(req.body);
    sendResponse(
      res,
      201,
      true,
      "Registered successfully. Please verify your email.",
      patient,
    );
  } catch (error) {
    next(error);
  }
};

export const verifyEmail: Handler = async (req, res, next) => {
  try {
    await authService.verifyPatientEmail(req.body.token);
    sendResponse(res, 200, true, "Email verified successfully");
  } catch (error) {
    next(error);
  }
};

export const loginPatient: Handler = async (req, res, next) => {
  try {
    const result = await authService.loginPatient(req.body);
    sendResponse(res, 200, true, "Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const loginStaff: Handler = async (req, res, next) => {
  try {
    const result = await authService.loginStaff(req.body);
    sendResponse(res, 200, true, "Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const createStaff: Handler = async (req, res, next) => {
  try {
    const staff = await authService.createStaff(req.body);
    sendResponse(res, 201, true, "Staff created successfully", staff);
  } catch (error) {
    next(error);
  }
};

export const refresh =
  (kind: AccountKind): Handler =>
  async (req, res, next) => {
    try {
      const tokens = await authService.refreshSession(
        kind,
        req.body.refreshToken,
      );
      sendResponse(res, 200, true, "Token refreshed", tokens);
    } catch (error) {
      next(error);
    }
  };

export const logout: Handler = async (req, res, next) => {
  try {
    await authService.logout(req.body.refreshToken);
    sendResponse(res, 200, true, "Logged out successfully");
  } catch (error) {
    next(error);
  }
};

export const forgotPassword =
  (kind: AccountKind): Handler =>
  async (req, res, next) => {
    try {
      await authService.forgotPassword(kind, req.body.email);
      sendResponse(
        res,
        200,
        true,
        "If the email is registered, a reset link has been sent",
      );
    } catch (error) {
      next(error);
    }
  };

export const resetPassword =
  (kind: AccountKind): Handler =>
  async (req, res, next) => {
    try {
      await authService.resetPassword(
        kind,
        req.body.token,
        req.body.password,
      );
      sendResponse(res, 200, true, "Password reset successfully");
    } catch (error) {
      next(error);
    }
  };

export const me: Handler = async (req, res, next) => {
  try {
    sendResponse(res, 200, true, "Current user fetched", req.user ?? null);
  } catch (error) {
    next(error);
  }
};