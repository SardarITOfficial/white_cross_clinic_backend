import * as yup from "yup";
import {
  MAX_RECIPIENTS,
  MESSAGE_MAX_LENGTH,
  NOTIFICATION_TYPE_PATTERN,
  RECIPIENT_TYPES,
  REFERENCE_TYPE_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "./notificationTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     SendNotificationRequest:
 *       type: object
 *       required: [recipientType, recipientIds, type, title, message]
 *       properties:
 *         recipientType: { type: string, enum: [patient, staff] }
 *         recipientIds:
 *           type: array
 *           minItems: 1
 *           maxItems: 100
 *           items: { type: string, format: uuid }
 *         type: { type: string, example: announcement, description: snake_case up to 100 characters }
 *         title: { type: string, maxLength: 255 }
 *         message: { type: string, maxLength: 2000 }
 *         referenceType: { type: string, nullable: true, maxLength: 50, example: booking }
 *         referenceId: { type: string, format: uuid, nullable: true }
 */

export const sendNotificationSchema = yup.object({
  recipientType: yup
    .string()
    .oneOf([...RECIPIENT_TYPES], "Invalid recipient type")
    .required("Recipient type is required"),
  recipientIds: yup
    .array()
    .of(yup.string().uuid("Invalid recipient id").required())
    .min(1, "At least one recipient is required")
    .max(MAX_RECIPIENTS, `At most ${MAX_RECIPIENTS} recipients are allowed`)
    .required("Recipient ids are required"),
  type: yup
    .string()
    .trim()
    .matches(
      NOTIFICATION_TYPE_PATTERN,
      "Type must be snake_case (letters, digits, underscores; 2-100 characters)",
    )
    .required("Type is required"),
  title: yup
    .string()
    .trim()
    .max(TITLE_MAX_LENGTH, `Title cannot exceed ${TITLE_MAX_LENGTH} characters`)
    .required("Title is required"),
  message: yup
    .string()
    .trim()
    .max(MESSAGE_MAX_LENGTH, `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters`)
    .required("Message is required"),
  referenceType: yup
    .string()
    .trim()
    .max(REFERENCE_TYPE_MAX_LENGTH)
    .nullable(),
  referenceId: yup
    .string()
    .uuid("Invalid reference id")
    .nullable()
    .when("referenceType", {
      is: (value: unknown) => !value,
      then: (schema) =>
        schema.test(
          "reference-type-required",
          "referenceType is required when referenceId is provided",
          (value) => !value,
        ),
    }),
});