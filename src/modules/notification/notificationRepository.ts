import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { NewNotificationData } from "./notificationTypes.js";

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  message: true,
  referenceType: true,
  referenceId: true,
  isRead: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

const historySelect = {
  ...notificationSelect,
  patientId: true,
  staffId: true,
  patient: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  staff: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
} satisfies Prisma.NotificationSelect;

const toCreateData = (
  data: NewNotificationData,
): Prisma.NotificationUncheckedCreateInput => ({
  ...(data.id ? { id: data.id } : {}),
  patientId: data.patientId,
  staffId: data.staffId,
  type: data.type,
  title: data.title,
  message: data.message,
  referenceType: data.referenceType,
  referenceId: data.referenceId,
});

export const listNotifications = (
  where: Prisma.NotificationWhereInput,
  skip: number,
  take: number,
) =>
  db.notification.findMany({
    where,
    select: notificationSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const listHistory = (
  where: Prisma.NotificationWhereInput,
  skip: number,
  take: number,
) =>
  db.notification.findMany({
    where,
    select: historySelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const countNotifications = (where: Prisma.NotificationWhereInput) =>
  db.notification.count({ where });

export const countUnread = (owner: Prisma.NotificationWhereInput) =>
  db.notification.count({ where: { ...owner, isRead: false } });

export const findOwned = (id: string, owner: Prisma.NotificationWhereInput) =>
  db.notification.findFirst({
    where: { id, ...owner },
    select: { id: true, isRead: true, readAt: true },
  });

/** Marks the notification as read only while it is still unread. */
export const markOneRead = (
  id: string,
  owner: Prisma.NotificationWhereInput,
  readAt: Date,
) =>
  db.notification.updateMany({
    where: { id, ...owner, isRead: false },
    data: { isRead: true, readAt },
  });

export const markAllRead = (
  owner: Prisma.NotificationWhereInput,
  readAt: Date,
) =>
  db.notification.updateMany({
    where: { ...owner, isRead: false },
    data: { isRead: true, readAt },
  });

export const deleteOwned = (id: string, owner: Prisma.NotificationWhereInput) =>
  db.notification.deleteMany({ where: { id, ...owner } });

export const findActivePatients = (ids: string[]) =>
  db.patient.findMany({
    where: { id: { in: ids }, status: "active", deletedAt: null },
    select: { id: true },
  });

export const findActiveStaff = (ids: string[]) =>
  db.staff.findMany({
    where: { id: { in: ids }, status: "active", deletedAt: null },
    select: { id: true },
  });

export const createNotifications = (
  data: NewNotificationData[],
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    await tx.notification.createMany({ data: data.map(toCreateData) });
    await tx.auditLog.create({ data: audit });
  });

/** Helper for other modules (booking, conversation, payment) to call later. */
export const createNotification = (data: NewNotificationData) =>
  db.notification.create({
    data: toCreateData(data),
    select: notificationSelect,
  });