import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import * as appointmentService from "./appointmentService.js";

type Handler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

const currentUserId = (req: Request): string => {
  if (!req.user) {
    throw new AppError("Unauthorized", 401);
  }
  return req.user.id;
};

export const getMyAppointments: Handler = async (req, res, next) => {
  try {
    const result = await appointmentService.listDoctorAppointments(
      currentUserId(req),
      req.query.date,
    );
    sendResponse(res, 200, true, "Appointments fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const updateStatus: Handler = async (req, res, next) => {
  try {
    const result = await appointmentService.updateStatus(
      req.params.id as string,
      req.body.status,
      { staffId: currentUserId(req), ipAddress: req.ip },
    );
    sendResponse(res, 200, true, "Appointment status updated", result);
  } catch (error) {
    next(error);
  }
};