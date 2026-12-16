import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreatePaymentIntentRequest:
 *       type: object
 *       required: [orderId]
 *       properties:
 *         orderId: { type: string, format: uuid }
 *     CreateRefundRequest:
 *       type: object
 *       required: [paymentId]
 *       properties:
 *         paymentId: { type: string, format: uuid }
 *         amount: { type: number, description: Omit to refund the remaining amount }
 *         reason: { type: string, maxLength: 500 }
 */

export const createIntentSchema = yup.object({
  orderId: yup.string().uuid("Invalid order id").required("orderId is required"),
});

export const createRefundSchema = yup.object({
  paymentId: yup
    .string()
    .uuid("Invalid payment id")
    .required("paymentId is required"),
  amount: yup
    .number()
    .positive("Amount must be greater than 0")
    .max(99_999_999.99, "Amount is too large")
    .test(
      "max-2-decimals",
      "At most 2 decimal places allowed",
      (value) => value === undefined || Number(value.toFixed(2)) === value,
    ),
  reason: yup.string().trim().max(500),
});
