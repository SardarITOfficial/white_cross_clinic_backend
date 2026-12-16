import * as yup from "yup";
import {
  CONVERSATION_STATUSES,
  MESSAGE_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
} from "./conversationTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     StartConversationRequest:
 *       type: object
 *       required: [subject, message]
 *       properties:
 *         subject: { type: string, maxLength: 255 }
 *         message: { type: string, maxLength: 2000 }
 *     SendMessageRequest:
 *       type: object
 *       required: [content]
 *       properties:
 *         content: { type: string, maxLength: 2000 }
 *     AddParticipantRequest:
 *       type: object
 *       required: [staffId]
 *       properties:
 *         staffId: { type: string, format: uuid }
 *     UpdateConversationStatusRequest:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [open, closed] }
 */

export const startConversationSchema = yup.object({
  subject: yup
    .string()
    .trim()
    .max(SUBJECT_MAX_LENGTH, `Subject cannot exceed ${SUBJECT_MAX_LENGTH} characters`)
    .required("Subject is required"),
  message: yup
    .string()
    .trim()
    .max(MESSAGE_MAX_LENGTH, `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters`)
    .required("Message is required"),
});

export const sendMessageSchema = yup.object({
  content: yup
    .string()
    .trim()
    .max(MESSAGE_MAX_LENGTH, `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters`)
    .required("Message content is required"),
});

export const addParticipantSchema = yup.object({
  staffId: yup
    .string()
    .uuid("Invalid staff id")
    .required("Staff id is required"),
});

export const updateConversationStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf([...CONVERSATION_STATUSES], "Invalid status")
    .required("Status is required"),
});