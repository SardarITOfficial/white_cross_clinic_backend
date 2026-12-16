import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  ConversationStatusValue,
  MessageSide,
  NewConversationData,
  NewMessageData,
} from "./conversationTypes.js";

const staffSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
} satisfies Prisma.StaffSelect;

const patientNameSelect = {
  id: true,
  firstName: true,
  lastName: true,
} satisfies Prisma.PatientSelect;

const patientSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
} satisfies Prisma.PatientSelect;

const messageSelect = {
  id: true,
  conversationId: true,
  senderPatientId: true,
  senderStaffId: true,
  messageType: true,
  messageContent: true,
  attachmentUrl: true,
  isRead: true,
  createdAt: true,
  senderPatient: { select: patientNameSelect },
  senderStaff: { select: staffSummarySelect },
} satisfies Prisma.MessageSelect;

const participantSelect = {
  staffId: true,
  joinedAt: true,
  staff: { select: staffSummarySelect },
} satisfies Prisma.ConversationParticipantSelect;

const detailSelect = {
  id: true,
  patientId: true,
  subject: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  patient: { select: patientSummarySelect },
  participants: {
    select: participantSelect,
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.ConversationSelect;

const summarySelect = {
  id: true,
  patientId: true,
  subject: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  patient: { select: patientSummarySelect },
  _count: { select: { participants: true } },
  messages: {
    select: messageSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
  },
} satisfies Prisma.ConversationSelect;

/** Unread messages for a reader are the ones sent by the other side. */
const unreadFilter = (reader: MessageSide): Prisma.MessageWhereInput =>
  reader === "patient"
    ? { senderStaffId: { not: null } }
    : { senderPatientId: { not: null } };

class RollbackSignal extends Error {}

export const createConversation = (data: NewConversationData) =>
  db.conversation.create({
    data: {
      patientId: data.patientId,
      subject: data.subject,
      messages: {
        create: {
          senderPatientId: data.patientId,
          messageType: "text",
          messageContent: data.message,
        },
      },
    },
    select: detailSelect,
  });

export const findConversationById = (id: string) =>
  db.conversation.findUnique({ where: { id }, select: detailSelect });

export const listConversations = (
  where: Prisma.ConversationWhereInput,
  skip: number,
  take: number,
) =>
  db.conversation.findMany({
    where,
    select: summarySelect,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const countConversations = (where: Prisma.ConversationWhereInput) =>
  db.conversation.count({ where });

export const countUnreadByConversation = (
  conversationIds: string[],
  reader: MessageSide,
) =>
  db.message.groupBy({
    by: ["conversationId"],
    where: {
      conversationId: { in: conversationIds },
      isRead: false,
      ...unreadFilter(reader),
    },
    _count: { _all: true },
  });

export const listMessages = (
  conversationId: string,
  skip: number,
  take: number,
) =>
  db.message.findMany({
    where: { conversationId },
    select: messageSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip,
    take,
  });

export const countMessages = (conversationId: string) =>
  db.message.count({ where: { conversationId } });

/**
 * Creates the message only while the conversation is open.
 * Returns null when the conversation is closed. A staff sender who is not
 * yet a participant joins in the same transaction.
 */
export const createMessage = (data: NewMessageData) =>
  db.$transaction(async (tx) => {
    const touched = await tx.conversation.updateMany({
      where: { id: data.conversationId, status: "open" },
      data: { updatedAt: new Date() },
    });
    if (touched.count === 0) return null;

    if (data.joinStaffId) {
      await tx.conversationParticipant.createMany({
        data: [
          { conversationId: data.conversationId, staffId: data.joinStaffId },
        ],
        skipDuplicates: true,
      });
    }

    return tx.message.create({
      data: {
        conversationId: data.conversationId,
        senderPatientId: data.senderPatientId,
        senderStaffId: data.senderStaffId,
        messageType: "text",
        messageContent: data.content,
      },
      select: messageSelect,
    });
  });

export const markMessagesRead = (conversationId: string, reader: MessageSide) =>
  db.message.updateMany({
    where: { conversationId, isRead: false, ...unreadFilter(reader) },
    data: { isRead: true },
  });

export const findStaffForParticipant = (id: string) =>
  db.staff.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      deletedAt: true,
      staffRoles: { select: { role: { select: { name: true } } } },
    },
  });

export const addParticipant = (
  conversationId: string,
  staffId: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const participant = await tx.conversationParticipant.create({
      data: { conversationId, staffId },
      select: participantSelect,
    });
    await tx.auditLog.create({ data: audit });
    return participant;
  });

/** Removes a participant; when `keepOne` is set the last one cannot be removed. */
export const removeParticipant = async (
  conversationId: string,
  staffId: string,
  keepOne: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
): Promise<"removed" | "missing" | "last"> => {
  try {
    return await db.$transaction(async (tx) => {
      const result = await tx.conversationParticipant.deleteMany({
        where: { conversationId, staffId },
      });
      if (result.count === 0) return "missing" as const;
      if (keepOne) {
        const remaining = await tx.conversationParticipant.count({
          where: { conversationId },
        });
        if (remaining === 0) throw new RollbackSignal();
      }
      await tx.auditLog.create({ data: audit });
      return "removed" as const;
    });
  } catch (error) {
    if (error instanceof RollbackSignal) return "last";
    throw error;
  }
};

/** Applies the change only if the conversation is still in the `from` status. */
export const transitionStatus = (
  id: string,
  from: ConversationStatusValue,
  to: ConversationStatusValue,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const result = await tx.conversation.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    if (result.count === 0) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });