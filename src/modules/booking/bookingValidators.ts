import * as yup from "yup";
import {
  BOOKING_NOTES_MAX_LENGTH,
  BOOKING_TYPES,
  MAX_BOOKING_ITEMS,
  MAX_BOOKING_ITEM_QUANTITY,
} from "./bookingTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     BookingItemInput:
 *       type: object
 *       description: Provide exactly one of medicalTestId or packageId
 *       properties:
 *         medicalTestId: { type: string, format: uuid }
 *         packageId: { type: string, format: uuid }
 *         quantity: { type: integer, minimum: 1, maximum: 10, default: 1 }
 *     CreateBookingRequest:
 *       type: object
 *       required: [bookingDate, bookingTime, bookingType, items]
 *       properties:
 *         bookingDate: { type: string, format: date, example: "2026-12-30" }
 *         bookingTime: { type: string, example: "09:30", description: 24-hour HH:mm }
 *         bookingType: { type: string, enum: [clinic, home_collection] }
 *         notes: { type: string, nullable: true, maxLength: 1000 }
 *         items:
 *           type: array
 *           minItems: 1
 *           maxItems: 20
 *           items: { $ref: '#/components/schemas/BookingItemInput' }
 *     UpdateBookingStatusRequest:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [confirmed, completed, cancelled, rejected] }
 *     UpdateBookingNotesRequest:
 *       type: object
 *       required: [notes]
 *       properties:
 *         notes: { type: string, nullable: true, maxLength: 1000 }
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const bookingItemSchema = yup
  .object({
    medicalTestId: yup.string().uuid("Invalid medical test id"),
    packageId: yup.string().uuid("Invalid package id"),
    quantity: yup
      .number()
      .integer("Quantity must be a whole number")
      .min(1, "Quantity must be at least 1")
      .max(
        MAX_BOOKING_ITEM_QUANTITY,
        `Quantity cannot exceed ${MAX_BOOKING_ITEM_QUANTITY}`,
      ),
  })
  .test(
    "exactly-one-target",
    "Each item needs exactly one of medicalTestId or packageId",
    (value) => Boolean(value?.medicalTestId) !== Boolean(value?.packageId),
  );

export const createBookingSchema = yup.object({
  bookingDate: yup
    .string()
    .trim()
    .matches(DATE_PATTERN, "bookingDate must be in YYYY-MM-DD format")
    .required("Booking date is required"),
  bookingTime: yup
    .string()
    .trim()
    .matches(TIME_PATTERN, "bookingTime must be in 24-hour HH:mm format")
    .required("Booking time is required"),
  bookingType: yup
    .string()
    .oneOf([...BOOKING_TYPES], "Invalid booking type")
    .required("Booking type is required"),
  notes: yup.string().trim().max(BOOKING_NOTES_MAX_LENGTH).nullable(),
  items: yup
    .array()
    .of(bookingItemSchema)
    .min(1, "At least one item is required")
    .max(MAX_BOOKING_ITEMS, `At most ${MAX_BOOKING_ITEMS} items are allowed`)
    .required("Items are required"),
});

export const updateBookingStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf(["confirmed", "completed", "cancelled", "rejected"], "Invalid status")
    .required("Status is required"),
});

export const updateBookingNotesSchema = yup.object({
  notes: yup
    .string()
    .trim()
    .max(BOOKING_NOTES_MAX_LENGTH)
    .nullable()
    .defined("Notes is required"),
});