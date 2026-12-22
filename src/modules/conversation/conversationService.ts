import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
} from "../../shared/utils/serviceHelpers.js";
import {
  buildAuditEntry,
  type AuditActor,
} from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as conversationRepository from "./conversationRepository.js";
import {
  CONVERSATION_STAFF_ROLES,
  CONVERSATION_STATUSES,
  PARTICIPANT_ROLES,
  STAFF_SCOPES,
} from "./conversationTypes.js";
import type {
  ConversationListQuery,
  ConversationStatusValue,
  MessageListQuery,
  MessageSide,
  StaffScopeValue,
  StartConversationRequest,
} from "./conversationTypes.js";

type ConversationRecord = NonNullable<
  Awaited<ReturnType<typeof conversationRepository.findConversationById>>
>;
type SummaryRecord = Awaited<
  ReturnType<typeof conversationRepository.listConversations>
>[number];
type MessageRecord = Awaited<
  ReturnType<typeof conversationRepository.listMessages>
>[number];
type ParticipantRecord = ConversationRecord["participants"][number];

type Access =
  | { side: "patient" }
  | { side: "staff"; isParticipant: boolean };

const isConversationStatus = (value: string): value is ConversationStatusValue =>
  (CONVERSATION_STATUSES as readonly string[]).includes(value);

const isStaffScope = (value: string): value is StaffScopeValue =>
  (STAFF_SCOPES as readonly string[]).includes(value);

const isManager = (user: AuthenticatedUser): boolean =>
  CONVERSATION_STAFF_ROLES.some((role) => user.roles.includes(role));

const toPagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const toMessageView = (message: MessageRecord) => ({
  id: message.id,
  conversationId: message.conversationId,
  senderType: message.senderPatientId
    ? ("patient" as const)
    : ("staff" as const),
  sender: message.senderPatient ?? message.senderStaff,
  messageType: message.messageType,
  content: message.messageContent,
  attachmentUrl: message.attachmentUrl,
  isRead: message.isRead,
  createdAt: message.createdAt,
});

const toParticipantView = (participant: ParticipantRecord) => ({
  staffId: participant.staffId,
  joinedAt: participant.joinedAt,
  staff: participant.staff,
});

const toConversationDetail = (record: ConversationRecord) => ({
  id: record.id,
  patientId: record.patientId,
  patient: record.patient,
  subject: record.subject,
  status: record.status,
  participants: record.participants.map(toParticipantView),
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const toConversationSummary = (record: SummaryRecord, unreadCount: number) => {
  const last = record.messages[0];
  return {
    id: record.id,
    patientId: record.patientId,
    patient: record.patient,
    subject: record.subject,
    status: record.status,
    participantCount: record._count.participants,
    unreadCount,
    lastMessage: last ? toMessageView(last) : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
};

const statusFilter = (
  status: string | undefined,
  fallback: "open" | "all",
): Prisma.ConversationWhereInput => {
  const value = status ?? fallback;
  if (value === "all") return {};
  if (!isConversationStatus(value)) {
    throw new AppError("Invalid status filter", 400);
  }
  return { status: value };
};

const scopeFilter = (
  staffId: string,
  scope: string | undefined,
): Prisma.ConversationWhereInput => {
  const value = scope ?? "all";
  if (!isStaffScope(value)) {
    throw new AppError("Invalid scope filter", 400);
  }
  const assigned: Prisma.ConversationWhereInput = {
    participants: { some: { staffId } },
  };
  const available: Prisma.ConversationWhereInput = {
    participants: { none: {} },
  };
  if (value === "assigned") return assigned;
  if (value === "available") return available;
  return { OR: [assigned, available] };
};

const paginateConversations = async (
  where: Prisma.ConversationWhereInput,
  reader: MessageSide,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;
  const [records, total] = await Promise.all([
    conversationRepository.listConversations(where, skip, limit),
    conversationRepository.countConversations(where),
  ]);
  const unread = await conversationRepository.countUnreadByConversation(
    records.map((record) => record.id),
    reader,
  );
  const unreadMap = new Map(
    unread.map((row) => [row.conversationId, row._count._all]),
  );
  return {
    items: records.map((record) =>
      toConversationSummary(record, unreadMap.get(record.id) ?? 0),
    ),
    pagination: toPagination(page, limit, total),
  };
};

/**
 * Patients see only their own conversations. Staff see conversations they
 * participate in, plus unassigned ones when they are admin or receptionist.
 * Anything else is reported as not found.
 */
const resolveAccess = (
  user: AuthenticatedUser,
  conversation: ConversationRecord,
): Access => {
  if (user.kind === "patient") {
    if (conversation.patientId !== user.id) {
      throw new AppError("Conversation not found", 404);
    }
    return { side: "patient" };
  }
  const isParticipant = conversation.participants.some(
    (participant) => participant.staffId === user.id,
  );
  const isAvailable = conversation.participants.length === 0 && isManager(user);
  if (!isParticipant && !isAvailable) {
    throw new AppError("Conversation not found", 404);
  }
  return { side: "staff", isParticipant };
};

const loadAccessible = async (user: AuthenticatedUser, id: string) => {
  assertUuid(id);
  const conversation = await conversationRepository.findConversationById(id);
  if (!conversation) {
    throw new AppError("Conversation not found", 404);
  }
  return { conversation, access: resolveAccess(user, conversation) };
};

const requireParticipant = (access: Access): void => {
  if (access.side !== "staff" || !access.isParticipant) {
    throw new AppError("Join the conversation first", 403);
  }
};

export const startConversation = async (
  patientId: string,
  data: StartConversationRequest,
) => {
  const record = await conversationRepository.createConversation({
    patientId,
    subject: data.subject.trim(),
    message: data.message.trim(),
  });
  return toConversationDetail(record);
};

export const listMyConversations = async (
  patientId: string,
  query: ConversationListQuery,
) =>
  paginateConversations(
    { ...statusFilter(query.status, "all"), patientId },
    "patient",
    query.page,
    query.limit,
  );

export const listStaffConversations = async (
  user: AuthenticatedUser,
  query: ConversationListQuery,
) =>
  paginateConversations(
    {
      ...statusFilter(query.status, "open"),
      ...scopeFilter(user.id, query.scope),
    },
    "staff",
    query.page,
    query.limit,
  );

export const getConversation = async (user: AuthenticatedUser, id: string) => {
  const { conversation } = await loadAccessible(user, id);
  return toConversationDetail(conversation);
};

export const listMessages = async (
  user: AuthenticatedUser,
  id: string,
  query: MessageListQuery,
) => {
  await loadAccessible(user, id);
  const skip = (query.page - 1) * query.limit;
  const [records, total] = await Promise.all([
    conversationRepository.listMessages(id, skip, query.limit),
    conversationRepository.countMessages(id),
  ]);
  return {
    items: records.map(toMessageView),
    pagination: toPagination(query.page, query.limit, total),
  };
};

export const sendMessage = async (
  user: AuthenticatedUser,
  id: string,
  content: string,
) => {
  const { conversation, access } = await loadAccessible(user, id);
  if (conversation.status === "closed") {
    throw new AppError("Conversation is closed", 409);
  }

  const message = await conversationRepository.createMessage({
    conversationId: id,
    senderPatientId: user.kind === "patient" ? user.id : null,
    senderStaffId: user.kind === "staff" ? user.id : null,
    content: content.trim(),
    joinStaffId:
      access.side === "staff" && !access.isParticipant ? user.id : undefined,
  });
  if (!message) {
    throw new AppError("Conversation is closed", 409);
  }
  return toMessageView(message);
};

export const markRead = async (user: AuthenticatedUser, id: string) => {
  const { access } = await loadAccessible(user, id);
  if (access.side === "staff") {
    requireParticipant(access);
  }
  const result = await conversationRepository.markMessagesRead(id, access.side);
  return { updated: result.count };
};

export const addParticipant = async (
  user: AuthenticatedUser,
  id: string,
  staffId: string,
  actor: AuditActor,
) => {
  assertUuid(staffId);
  await loadAccessible(user, id);

  const target = await conversationRepository.findStaffForParticipant(staffId);
  if (!target || target.deletedAt !== null) {
    throw new AppError("Staff member not found", 404);
  }
  if (target.status !== "active") {
    throw new AppError("Staff member is not active", 400);
  }
  const allowedRole = target.staffRoles.some((entry) =>
    (PARTICIPANT_ROLES as readonly string[]).includes(entry.role.name),
  );
  if (!allowedRole) {
    throw new AppError(
      "Only admin, receptionist or doctor staff can join a conversation",
      400,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "PARTICIPANT_ADD",
    entityType: "conversation",
    entityId: id,
    newValues: { staffId },
  });
  try {
    const participant = await conversationRepository.addParticipant(
      id,
      staffId,
      audit,
    );
    return toParticipantView(participant);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Staff member is already a participant", 409);
    }
    throw error;
  }
};

export const removeParticipant = async (
  user: AuthenticatedUser,
  id: string,
  staffId: string,
  actor: AuditActor,
) => {
  assertUuid(staffId);
  const { conversation, access } = await loadAccessible(user, id);
  requireParticipant(access);

  const audit = buildAuditEntry(actor, {
    action: "PARTICIPANT_REMOVE",
    entityType: "conversation",
    entityId: id,
    oldValues: { staffId },
  });
  const result = await conversationRepository.removeParticipant(
    id,
    staffId,
    conversation.status === "open",
    audit,
  );
  if (result === "missing") {
    throw new AppError("Participant not found", 404);
  }
  if (result === "last") {
    throw new AppError(
      "The last participant cannot be removed from an open conversation",
      409,
    );
  }
  return { conversationId: id, staffId };
};

export const updateStatus = async (
  user: AuthenticatedUser,
  id: string,
  status: ConversationStatusValue,
  actor: AuditActor,
) => {
  const { conversation, access } = await loadAccessible(user, id);
  requireParticipant(access);

  if (conversation.status === status) {
    throw new AppError(`Conversation is already ${status}`, 409);
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "conversation",
    entityId: id,
    oldValues: { status: conversation.status },
    newValues: { status },
  });
  const changed = await conversationRepository.transitionStatus(
    id,
    conversation.status,
    status,
    audit,
  );
  if (!changed) {
    throw new AppError("Conversation status changed, please retry", 409);
  }
  return { id, status };
};