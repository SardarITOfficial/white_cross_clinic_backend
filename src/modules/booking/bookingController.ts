import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as bookingService from "./bookingService.js";
import type { BookingListQuery } from "./bookingTypes.js";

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

const listQueryOf = (req: Request): BookingListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
  status: optionalString(req.query.status),
  dateFrom: optionalString(req.query.dateFrom),
  dateTo: optionalString(req.query.dateTo),
});

export const createBooking: Handler = async (req, res, next) => {
  try {
    const booking = await bookingService.createBooking(
      currentUser(req).id,
      req.body,
    );
    sendResponse(res, 201, true, "Booking created successfully", booking);
  } catch (error) {
    next(error);
  }
};

export const getMyBookings: Handler = async (req, res, next) => {
  try {
    const result = await bookingService.listMyBookings(
      currentUser(req).id,
      listQueryOf(req),
    );
    sendResponse(res, 200, true, "Bookings fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const listBookings: Handler = async (req, res, next) => {
  try {
    const result = await bookingService.listAllBookings(listQueryOf(req));
    sendResponse(res, 200, true, "Bookings fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getBooking: Handler = async (req, res, next) => {
  try {
    const booking = await bookingService.getBooking(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Booking fetched successfully", booking);
  } catch (error) {
    next(error);
  }
};

export const getBookingItems: Handler = async (req, res, next) => {
  try {
    const items = await bookingService.getBookingItems(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Booking items fetched successfully", items);
  } catch (error) {
    next(error);
  }
};

export const cancelBooking: Handler = async (req, res, next) => {
  try {
    const result = await bookingService.cancelOwnBooking(
      currentUser(req).id,
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Booking cancelled successfully", result);
  } catch (error) {
    next(error);
  }
};

export const updateStatus: Handler = async (req, res, next) => {
  try {
    const result = await bookingService.updateStatus(
      req.params.id as string,
      req.body.status,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Booking status updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const updateNotes: Handler = async (req, res, next) => {
  try {
    const result = await bookingService.updateNotes(
      req.params.id as string,
      req.body.notes as string | null,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Booking notes updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getStatistics: Handler = async (req, res, next) => {
  try {
    const stats = await bookingService.getStatistics(currentUser(req), {
      dateFrom: optionalString(req.query.dateFrom),
      dateTo: optionalString(req.query.dateTo),
    });
    sendResponse(res, 200, true, "Booking statistics fetched successfully", stats);
  } catch (error) {
    next(error);
  }
};