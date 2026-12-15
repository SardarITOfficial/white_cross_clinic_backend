import * as yup from "yup";
import { MAX_CART_ITEM_QUANTITY } from "./cartTypes.js";

/**
 * @openapi
 * components:
 *   schemas:
 *     AddCartItemRequest:
 *       type: object
 *       description: Provide exactly one of medicalTestId or packageId
 *       properties:
 *         medicalTestId: { type: string, format: uuid }
 *         packageId: { type: string, format: uuid }
 *         quantity: { type: integer, minimum: 1, maximum: 10, default: 1 }
 *     UpdateCartItemRequest:
 *       type: object
 *       required: [quantity]
 *       properties:
 *         quantity: { type: integer, minimum: 1, maximum: 10 }
 */

const quantityField = () =>
  yup
    .number()
    .integer("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(
      MAX_CART_ITEM_QUANTITY,
      `Quantity cannot exceed ${MAX_CART_ITEM_QUANTITY}`,
    );

export const addCartItemSchema = yup
  .object({
    medicalTestId: yup.string().uuid("Invalid medical test id"),
    packageId: yup.string().uuid("Invalid package id"),
    quantity: quantityField(),
  })
  .test(
    "exactly-one-target",
    "Provide exactly one of medicalTestId or packageId",
    (value) => Boolean(value?.medicalTestId) !== Boolean(value?.packageId),
  );

export const updateCartItemSchema = yup.object({
  quantity: quantityField().required("Quantity is required"),
});