import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AuditActor } from "../../shared/utils/audit.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as conversationService from "./conversationService.js";
import type {
  ConversationListQuery,
  MessageListQuery,
} from "./conversationTypes.js";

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

const listQueryOf = (req: Request): ConversationListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
  status: optionalString(req.query.status),
  scope: optionalString(req.query.scope),
});

const messageQueryOf = (req: Request): MessageListQuery => ({
  page: toBoundedInt(req.query.page, 1, 1_000_000),
  limit: toBoundedInt(req.query.limit, 20, 50),
});

export const startConversation: Handler = async (req, res, next) => {
  try {
    const conversation = await conversationService.startConversation(
      currentUser(req).id,
      req.body,
    );
    sendResponse(res, 201, true, "Conversation started successfully", conversation);
  } catch (error) {
    next(error);
  }
};

export const getMyConversations: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.listMyConversations(
      currentUser(req).id,
      listQueryOf(req),
    );
    sendResponse(res, 200, true, "Conversations fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const listConversations: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.listStaffConversations(
      currentUser(req),
      listQueryOf(req),
    );
    sendResponse(res, 200, true, "Conversations fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getConversation: Handler = async (req, res, next) => {
  try {
    const conversation = await conversationService.getConversation(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Conversation fetched successfully", conversation);
  } catch (error) {
    next(error);
  }
};

export const getMessages: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.listMessages(
      currentUser(req),
      req.params.id as string,
      messageQueryOf(req),
    );
    sendResponse(res, 200, true, "Messages fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const sendMessage: Handler = async (req, res, next) => {
  try {
    const message = await conversationService.sendMessage(
      currentUser(req),
      req.params.id as string,
      req.body.content as string,
    );
    sendResponse(res, 201, true, "Message sent successfully", message);
  } catch (error) {
    next(error);
  }
};

export const markRead: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.markRead(
      currentUser(req),
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Messages marked as read", result);
  } catch (error) {
    next(error);
  }
};

export const addParticipant: Handler = async (req, res, next) => {
  try {
    const participant = await conversationService.addParticipant(
      currentUser(req),
      req.params.id as string,
      req.body.staffId as string,
      actorOf(req),
    );
    sendResponse(res, 201, true, "Participant added successfully", participant);
  } catch (error) {
    next(error);
  }
};

export const removeParticipant: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.removeParticipant(
      currentUser(req),
      req.params.id as string,
      req.params.staffId as string,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Participant removed successfully", result);
  } catch (error) {
    next(error);
  }
};

export const updateStatus: Handler = async (req, res, next) => {
  try {
    const result = await conversationService.updateStatus(
      currentUser(req),
      req.params.id as string,
      req.body.status,
      actorOf(req),
    );
    sendResponse(res, 200, true, "Conversation status updated successfully", result);
  } catch (error) {
    next(error);
  }
};