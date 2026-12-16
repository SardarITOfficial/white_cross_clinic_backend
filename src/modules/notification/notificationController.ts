import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as notificationService from "./notificationService.js";
import type {
  NotificationHistoryQuery,
  NotificationListQuery,
} from "./notificationTypes.js";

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

const listQueryOf = (req: Request): NotificationListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
  isRead: optionalString(req.query.isRead),
});

const historyQueryOf = (req: Request): NotificationHistoryQuery => ({
  ...listQueryOf(req),
  recipientType: optionalString(req.query.recipientType),
  type: optionalString(req.query.type),
  dateFrom: optionalString(req.query.dateFrom),
  dateTo: optionalString(req.query.dateTo),
});

export const listMine: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.listMine(
      currentUser(req),
      listQueryOf(req),
    );
    sendResponse(res, 200, true, "Notifications fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getUnreadCount: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.getUnreadCount(currentUser(req));
    sendResponse(res, 200, true, "Unread count fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const markRead: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.markRead(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Notification marked as read", result);
  } catch (error) {
    next(error);
  }
};

export const markAllRead: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.markAllRead(currentUser(req));
    sendResponse(res, 200, true, "Notifications marked as read", result);
  } catch (error) {
    next(error);
  }
};

export const remove: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.remove(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Notification deleted successfully", result);
  } catch (error) {
    next(error);
  }
};

export const send: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.send(req.body, actorOf(req));
    sendResponse(res, 201, true, "Notifications sent successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getHistory: Handler = async (req, res, next) => {
  try {
    const result = await notificationService.getHistory(historyQueryOf(req));
    sendResponse(res, 200, true, "Notification history fetched successfully", result);
  } catch (error) {
    next(error);
  }
};