import * as yup from "yup";
import { ORDER_STATUSES } from "./orderTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     CheckoutRequest:
 *       type: object
 *       properties:
 *         notes: { type: string, maxLength: 1000 }
 *         billingAddress:
 *           type: object
 *           required: [line1, city, country]
 *           properties:
 *             line1: { type: string }
 *             line2: { type: string }
 *             city: { type: string }
 *             postalCode: { type: string }
 *             country: { type: string }
 *     UpdateOrderStatusRequest:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [pending, processing, completed, cancelled] }
 */

const billingAddressSchema = yup
  .object({
    line1: yup.string().trim().max(255).required("Address line 1 is required"),
    line2: yup.string().trim().max(255),
    city: yup.string().trim().max(100).required("City is required"),
    postalCode: yup.string().trim().max(20),
    country: yup.string().trim().max(100).required("Country is required"),
  })
  .default(undefined);

export const checkoutSchema = yup.object({
  notes: yup.string().trim().max(1000),
  billingAddress: billingAddressSchema,
});

export const updateOrderStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf([...ORDER_STATUSES], "Invalid order status")
    .required("Status is required"),
});
