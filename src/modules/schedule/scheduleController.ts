import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import * as scheduleService from "./scheduleService.js";

const currentUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError("Unauthorized", 401);
  }
  return req.user.id;
};

export const getMySchedule = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await scheduleService.getSchedule(currentUserId(req));
    sendResponse(res, 200, true, "Schedule fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const saveMySchedule = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await scheduleService.saveSchedule(
      currentUserId(req),
      req.body.available,
    );
    sendResponse(res, 200, true, "Schedule saved successfully", result);
  } catch (error) {
    next(error);
  }
};