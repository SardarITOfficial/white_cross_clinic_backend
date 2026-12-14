import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import env from "../../config/env.js";
import AppError from "../utils/AppError.js";
import { resolveAuthenticatedUser } from "../../modules/auth/authService.js";
import type { AccessTokenPayload } from "../../modules/auth/authTypes.js";

const authMiddleware = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(new AppError("Unauthorized, token missing", 401));
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return next(new AppError("Unauthorized, token missing", 401));
  }

  let decoded: Partial<AccessTokenPayload>;
  try {
    decoded = jwt.verify(token, env.jwtSecret) as Partial<AccessTokenPayload>;
  } catch {
    return next(new AppError("Invalid or expired token", 401));
  }

  if (
    typeof decoded.id !== "string" ||
    (decoded.kind !== "patient" && decoded.kind !== "staff")
  ) {
    return next(new AppError("Invalid or expired token", 401));
  }

  try {
    const user = await resolveAuthenticatedUser(decoded.id, decoded.kind);
    if (!user) {
      return next(new AppError("Account not found or not active", 401));
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

export default authMiddleware;