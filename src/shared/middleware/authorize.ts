import type { Request, Response, NextFunction } from "express";
import AppError from "../utils/AppError.js";

export const requireRole =
  (...roles: string[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.user;
    if (
      !user ||
      user.kind !== "staff" ||
      !roles.some((role) => user.roles.includes(role))
    ) {
      return next(new AppError("Forbidden", 403));
    }
    next();
  };

export const requirePermission =
  (...permissions: string[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.user;
    if (
      !user ||
      user.kind !== "staff" ||
      !permissions.every((permission) => user.permissions.includes(permission))
    ) {
      return next(new AppError("Forbidden", 403));
    }
    next();
  };

export const requirePatient = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (req.user?.kind !== "patient") {
    return next(new AppError("Forbidden", 403));
  }
  next();
};
