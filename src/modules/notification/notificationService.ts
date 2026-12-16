import crypto from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import { assertUuid } from "../../shared/utils/serviceHelpers.js";
import {
  buildAuditEntry,
  type AuditActor,
} from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as notificationRepository from "./notificationRepository.js";
import { RECIPIENT_TYPES } from "./notificationTypes.js";
import type {
  NewNotificationData,
  NotificationHistoryQuery,
  NotificationListQuery,
  RecipientType,
  SendNotificationRequest,
} from "./notificationTypes.js";

type HistoryRecord = Awaited<
  ReturnType<typeof notificationRepository.listHistory>
>[number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const ownerOf = (user: AuthenticatedUser): Prisma.NotificationWhereInput =>
  user.kind === "patient" ? { patientId: user.id } : { staffId: user.id };

const parseIsRead = (value: string | undefined): boolean | undefined => {
  if (value === undefined) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new AppError("Invalid isRead filter", 400);
};

const parseDateOnly = (value: string): Date => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !DATE_PATTERN.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(`Invalid date: ${value}`, 400);
  }
  return date;
};

const isRecipientType = (value: string): value is RecipientType =>
  (RECIPIENT_TYPES as readonly string[]).includes(value);

const toPagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const toHistoryView = (record: HistoryRecord) => ({
  id: record.id,
  recipientType: record.patientId ? ("patient" as const) : ("staff" as const),
  recipient: record.patient ?? record.staff,
  type: record.type,
  title: record.title,
  message: record.message,
  referenceType: record.referenceType,
  referenceId: record.referenceId,
  isRead: record.isRead,
  readAt: record.readAt,
  createdAt: record.createdAt,
});

const buildHistoryFilters = (
  query: NotificationHistoryQuery,
): Prisma.NotificationWhereInput => {
  const where: Prisma.NotificationWhereInput = {};

  if (query.recipientType) {
    if (!isRecipientType(query.recipientType)) {
      throw new AppError("Invalid recipientType filter", 400);
    }
    if (query.recipientType === "patient") {
      where.patientId = { not: null };
    } else {
      where.staffId = { not: null };
    }
  }
  if (query.type) where.type = query.type;

  const isRead = parseIsRead(query.isRead);
  if (isRead !== undefined) where.isRead = isRead;

  const range: { gte?: Date; lt?: Date } = {};
  const from = query.dateFrom ? parseDateOnly(query.dateFrom) : undefined;
  const to = query.dateTo ? parseDateOnly(query.dateTo) : undefined;
  if (from && to && from > to) {
    throw new AppError("dateFrom must not be after dateTo", 400);
  }
  if (from) range.gte = from;
  if (to) range.lt = new Date(to.getTime() + DAY_MS);
  if (range.gte || range.lt) where.createdAt = range;

  return where;
};

export const listMine = async (
  user: AuthenticatedUser,
  query: NotificationListQuery,
) => {
  const where: Prisma.NotificationWhereInput = { ...ownerOf(user) };
  const isRead = parseIsRead(query.isRead);
  if (isRead !== undefined) where.isRead = isRead;

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    notificationRepository.listNotifications(where, skip, query.limit),
    notificationRepository.countNotifications(where),
  ]);
  return { items, pagination: toPagination(query.page, query.limit, total) };
};

export const getUnreadCount = async (user: AuthenticatedUser) => ({
  unreadCount: await notificationRepository.countUnread(ownerOf(user)),
});

export const markRead = async (user: AuthenticatedUser, id: string) => {
  assertUuid(id);
  const owner = ownerOf(user);
  const existing = await notificationRepository.findOwned(id, owner);
  if (!existing) {
    throw new AppError("Notification not found", 404);
  }
  if (existing.isRead) {
    return { id, isRead: true, readAt: existing.readAt };
  }
  const readAt = new Date();
  await notificationRepository.markOneRead(id, owner, readAt);
  return { id, isRead: true, readAt };
};

export const markAllRead = async (user: AuthenticatedUser) => {
  const result = await notificationRepository.markAllRead(
    ownerOf(user),
    new Date(),
  );
  return { updated: result.count };
};

export const remove = async (user: AuthenticatedUser, id: string) => {
  assertUuid(id);
  const result = await notificationRepository.deleteOwned(id, ownerOf(user));
  if (result.count === 0) {
    throw new AppError("Notification not found", 404);
  }
  return { id };
};

export const send = async (
  data: SendNotificationRequest,
  actor: AuditActor,
) => {
  const recipientIds = [...new Set(data.recipientIds)];
  const found =
    data.recipientType === "patient"
      ? await notificationRepository.findActivePatients(recipientIds)
      : await notificationRepository.findActiveStaff(recipientIds);
  if (found.length !== recipientIds.length) {
    throw new AppError(
      "One or more recipients were not found or are not active",
      404,
    );
  }

  const rows: NewNotificationData[] = recipientIds.map((recipientId) => ({
    id: crypto.randomUUID(),
    patientId: data.recipientType === "patient" ? recipientId : null,
    staffId: data.recipientType === "staff" ? recipientId : null,
    type: data.type.trim(),
    title: data.title.trim(),
    message: data.message.trim(),
    referenceType: data.referenceType?.trim() || null,
    referenceId: data.referenceId ?? null,
  }));
  const [first] = rows;
  if (!first?.id) {
    throw new AppError("At least one recipient is required", 400);
  }

  const audit = buildAuditEntry(actor, {
    action: "NOTIFICATION_SEND",
    entityType: "notification",
    entityId: first.id,
    newValues: {
      recipientType: data.recipientType,
      recipientCount: rows.length,
      type: first.type,
      title: first.title,
    },
  });
  await notificationRepository.createNotifications(rows, audit);
  return { sent: rows.length };
};

export const getHistory = async (query: NotificationHistoryQuery) => {
  const where = buildHistoryFilters(query);
  const skip = (query.page - 1) * query.limit;
  const [records, total] = await Promise.all([
    notificationRepository.listHistory(where, skip, query.limit),
    notificationRepository.countNotifications(where),
  ]);
  return {
    items: records.map(toHistoryView),
    pagination: toPagination(query.page, query.limit, total),
  };
};