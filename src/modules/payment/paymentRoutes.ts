import { Router } from "express";
import * as paymentController from "./paymentController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requirePatientOrRole,
  requireRole,
} from "../../shared/middleware/authorize.js";
import { createIntentSchema, createRefundSchema } from "./paymentValidators.js";

const router = Router();
const adminOnly = requireRole("admin");
const ownerOrAdmin = requirePatientOrRole("admin");

/**
 * @openapi
 * /api/v1/payments/webhook/stripe:
 *   post:
 *     tags: [Payments]
 *     summary: Stripe webhook, mounted in app.ts with a raw body
 *     parameters:
 *       - { in: header, name: stripe-signature, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Event received }
 *       400: { description: Invalid signature }
 */

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/payments/create-intent:
 *   post:
 *     tags: [Payments]
 *     summary: Create or reuse a PaymentIntent for an order (patient)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreatePaymentIntentRequest' }
 *     responses:
 *       201: { description: PaymentIntent created }
 *       200: { description: Existing PaymentIntent reused }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 *       409: { description: Order cannot be paid }
 *       502: { description: Stripe error }
 *       503: { description: Payments not configured }
 */
router.post(
  "/create-intent",
  requirePatient,
  validate(createIntentSchema),
  paymentController.createIntent,
);

/**
 * @openapi
 * /api/v1/payments/refunds:
 *   post:
 *     tags: [Payments]
 *     summary: Refund a payment (admin)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateRefundRequest' }
 *     responses:
 *       201: { description: Refund created }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 *       409: { description: Refund not allowed }
 *       502: { description: Stripe error }
 */
router.post(
  "/refunds",
  adminOnly,
  validate(createRefundSchema),
  paymentController.createRefund,
);

/**
 * @openapi
 * /api/v1/payments/refunds:
 *   get:
 *     tags: [Payments]
 *     summary: List refunds (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, succeeded, failed] } }
 *     responses:
 *       200: { description: Paginated refunds }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get(
  "/refunds",
  adminOnly,
  paymentController.listRefunds,
);

/**
 * @openapi
 * /api/v1/payments/refunds/{id}:
 *   get:
 *     tags: [Payments]
 *     summary: Get refund details (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Refund }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 */
router.get(
  "/refunds/:id",
  adminOnly,
  paymentController.getRefund,
);

/**
 * @openapi
 * /api/v1/payments/order/{orderId}:
 *   get:
 *     tags: [Payments]
 *     summary: Get an order's payments (owner, admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: orderId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Payments }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 */
router.get(
  "/order/:orderId",
  ownerOrAdmin,
  paymentController.getOrderPayments,
);

/**
 * @openapi
 * /api/v1/payments:
 *   get:
 *     tags: [Payments]
 *     summary: List payments (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, processing, succeeded, failed, cancelled] } }
 *     responses:
 *       200: { description: Paginated payments }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get(
  "/",
  adminOnly,
  paymentController.listPayments,
);

/**
 * @openapi
 * /api/v1/payments/{id}:
 *   get:
 *     tags: [Payments]
 *     summary: Get payment details (owner, admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Payment }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 */
router.get(
  "/:id",
  ownerOrAdmin,
  paymentController.getPayment,
);

/**
 * @openapi
 * /api/v1/payments/{id}/retry:
 *   post:
 *     tags: [Payments]
 *     summary: Retry a failed payment (patient)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       201: { description: New PaymentIntent created }
 *       200: { description: Existing PaymentIntent reused }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 *       409: { description: Payment cannot be retried }
 */
router.post(
  "/:id/retry",
  requirePatient,
  paymentController.retryPayment,
);

/**
 * @openapi
 * /api/v1/payments/{id}/refunds:
 *   get:
 *     tags: [Payments]
 *     summary: Get a payment's refunds (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Refunds }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Not found }
 */
router.get(
  "/:id/refunds",
  adminOnly,
  paymentController.getPaymentRefunds,
);

export default router;
