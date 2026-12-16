export const CONVERSATION_STATUSES = ["open", "closed"] as const;
export const STAFF_SCOPES = ["assigned", "available", "all"] as const;
export const CONVERSATION_STAFF_ROLES = ["admin", "receptionist"] as const;
export const PARTICIPANT_ROLES = ["admin", "receptionist", "doctor"] as const;

export type ConversationStatusValue = (typeof CONVERSATION_STATUSES)[number];
export type StaffScopeValue = (typeof STAFF_SCOPES)[number];
export type MessageSide = "patient" | "staff";

export const SUBJECT_MAX_LENGTH = 255;
export const MESSAGE_MAX_LENGTH = 2000;

export interface StartConversationRequest {
  subject: string;
  message: string;
}

export interface SendMessageRequest {
  content: string;
}

export interface AddParticipantRequest {
  staffId: string;
}

export interface UpdateConversationStatusRequest {
  status: ConversationStatusValue;
}

export interface ConversationListQuery {
  page: number;
  limit: number;
  status?: string | undefined;
  scope?: string | undefined;
}

export interface MessageListQuery {
  page: number;
  limit: number;
}

export interface NewConversationData {
  patientId: string;
  subject: string;
  message: string;
}

export interface NewMessageData {
  conversationId: string;
  senderPatientId: string | null;
  senderStaffId: string | null;
  content: string;
  joinStaffId?: string | undefined;
}