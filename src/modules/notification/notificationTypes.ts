export const RECIPIENT_TYPES = ["patient", "staff"] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

export const MAX_RECIPIENTS = 100;
export const TITLE_MAX_LENGTH = 255;
export const MESSAGE_MAX_LENGTH = 2000;
export const REFERENCE_TYPE_MAX_LENGTH = 50;
export const NOTIFICATION_TYPE_PATTERN = /^[a-z][a-z0-9_]{1,99}$/;

export interface SendNotificationRequest {
  recipientType: RecipientType;
  recipientIds: string[];
  type: string;
  title: string;
  message: string;
  referenceType?: string | null | undefined;
  referenceId?: string | null | undefined;
}

export interface NotificationListQuery {
  page: number;
  limit: number;
  isRead?: string | undefined;
}

export interface NotificationHistoryQuery extends NotificationListQuery {
  recipientType?: string | undefined;
  type?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface NewNotificationData {
  id?: string | undefined;
  patientId: string | null;
  staffId: string | null;
  type: string;
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
}