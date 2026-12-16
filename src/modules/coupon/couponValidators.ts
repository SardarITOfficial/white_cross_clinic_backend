import * as yup from "yup";
import {
  COUPON_CODE_PATTERN,
  DESCRIPTION_MAX_LENGTH,
  DISCOUNT_TYPES,
  MAX_AMOUNT,
  MAX_INT,
} from "./couponTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreateCouponRequest:
 *       type: object
 *       required: [code, discountType, discountValue]
 *       properties:
 *         code: { type: string, example: WELCOME10, description: 3 to 50 characters (letters or digits or underscore or hyphen) stored uppercase }
 *         description: { type: string, nullable: true, maxLength: 500 }
 *         discountType: { type: string, enum: [percentage, fixed] }
 *         discountValue: { type: number, example: 10, description: Percentage up to 100 or a fixed amount }
 *         minimumOrderAmount: { type: number, nullable: true, minimum: 0 }
 *         maximumDiscount: { type: number, nullable: true }
 *         usageLimit: { type: integer, nullable: true, minimum: 1 }
 *         perPatientLimit: { type: integer, nullable: true, minimum: 1 }
 *         startsAt: { type: string, format: date-time, nullable: true }
 *         expiresAt: { type: string, format: date-time, nullable: true }
 *         isActive: { type: boolean, default: true }
 *     UpdateCouponRequest:
 *       type: object
 *       description: Send only the fields to change. Code and discount type and value are locked once the coupon has usages.
 *       properties:
 *         code: { type: string }
 *         description: { type: string, nullable: true, maxLength: 500 }
 *         discountType: { type: string, enum: [percentage, fixed] }
 *         discountValue: { type: number }
 *         minimumOrderAmount: { type: number, nullable: true, minimum: 0 }
 *         maximumDiscount: { type: number, nullable: true }
 *         usageLimit: { type: integer, nullable: true, minimum: 1 }
 *         perPatientLimit: { type: integer, nullable: true, minimum: 1 }
 *         startsAt: { type: string, format: date-time, nullable: true }
 *         expiresAt: { type: string, format: date-time, nullable: true }
 *     UpdateCouponStatusRequest:
 *       type: object
 *       required: [isActive]
 *       properties:
 *         isActive: { type: boolean }
 *     ValidateCouponRequest:
 *       type: object
 *       required: [code, orderAmount]
 *       properties:
 *         code: { type: string, example: WELCOME10 }
 *         orderAmount: { type: number, example: 120.5 }
 */

const upperTrim = (value: unknown): unknown =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

const codeField = yup
  .string()
  .transform(upperTrim)
  .matches(
    COUPON_CODE_PATTERN,
    "Code must be 3-50 characters using letters or digits or _ or -",
  );

const money = (label: string) =>
  yup
    .number()
    .typeError(`${label} must be a number`)
    .max(MAX_AMOUNT, `${label} is too large`);

const limit = (label: string) =>
  yup
    .number()
    .typeError(`${label} must be a number`)
    .integer(`${label} must be a whole number`)
    .min(1, `${label} must be at least 1`)
    .max(MAX_INT, `${label} is too large`)
    .nullable();

const dateField = (label: string) =>
  yup.date().typeError(`${label} must be a valid date`).nullable();

const descriptionField = yup
  .string()
  .trim()
  .max(
    DESCRIPTION_MAX_LENGTH,
    `Description cannot exceed ${DESCRIPTION_MAX_LENGTH} characters`,
  )
  .nullable();

export const createCouponSchema = yup.object({
  code: codeField.required("Code is required"),
  description: descriptionField,
  discountType: yup
    .string()
    .oneOf([...DISCOUNT_TYPES], "Invalid discount type")
    .required("Discount type is required"),
  discountValue: money("Discount value")
    .moreThan(0, "Discount value must be greater than 0")
    .required("Discount value is required"),
  minimumOrderAmount: money("Minimum order amount")
    .min(0, "Minimum order amount cannot be negative")
    .nullable(),
  maximumDiscount: money("Maximum discount")
    .moreThan(0, "Maximum discount must be greater than 0")
    .nullable(),
  usageLimit: limit("Usage limit"),
  perPatientLimit: limit("Per patient limit"),
  startsAt: dateField("startsAt"),
  expiresAt: dateField("expiresAt"),
  isActive: yup.boolean(),
});

export const updateCouponSchema = yup.object({
  code: codeField,
  description: descriptionField,
  discountType: yup.string().oneOf([...DISCOUNT_TYPES], "Invalid discount type"),
  discountValue: money("Discount value").moreThan(
    0,
    "Discount value must be greater than 0",
  ),
  minimumOrderAmount: money("Minimum order amount")
    .min(0, "Minimum order amount cannot be negative")
    .nullable(),
  maximumDiscount: money("Maximum discount")
    .moreThan(0, "Maximum discount must be greater than 0")
    .nullable(),
  usageLimit: limit("Usage limit"),
  perPatientLimit: limit("Per patient limit"),
  startsAt: dateField("startsAt"),
  expiresAt: dateField("expiresAt"),
});

export const updateCouponStatusSchema = yup.object({
  isActive: yup
    .boolean()
    .typeError("isActive must be true or false")
    .required("isActive is required"),
});

export const validateCouponSchema = yup.object({
  code: yup
    .string()
    .transform(upperTrim)
    .max(50, "Code cannot exceed 50 characters")
    .required("Code is required"),
  orderAmount: money("Order amount")
    .moreThan(0, "Order amount must be greater than 0")
    .required("Order amount is required"),
});