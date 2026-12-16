import { Router } from "express";
import * as couponController from "./couponController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requireRole,
} from "../../shared/middleware/authorize.js";
import {
  createCouponSchema,
  updateCouponSchema,
  updateCouponStatusSchema,
  validateCouponSchema,
} from "./couponValidators.js";

const router = Router();
const adminOnly = requireRole("admin");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/coupons/validate:
 *   post:
 *     tags: [Coupons]
 *     summary: Check a coupon code for an order amount (patient only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ValidateCouponRequest' }
 *     responses:
 *       200: { description: Result with valid flag and reason and discount amount }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.post(
  "/validate",
  requirePatient,
  validate(validateCouponSchema),
  couponController.validateCoupon,
);

/**
 * @openapi
 * /api/v1/coupons/available:
 *   get:
 *     tags: [Coupons]
 *     summary: List coupons the patient can use now (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *     responses:
 *       200: { description: Paginated available coupons }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/available", requirePatient, couponController.getAvailable);

/**
 * @openapi
 * /api/v1/coupons:
 *   post:
 *     tags: [Coupons]
 *     summary: Create a coupon (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateCouponRequest' }
 *     responses:
 *       201: { description: Coupon created }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Coupon code already exists }
 */
router.post(
  "/",
  adminOnly,
  validate(createCouponSchema),
  couponController.createCoupon,
);

/**
 * @openapi
 * /api/v1/coupons:
 *   get:
 *     tags: [Coupons]
 *     summary: List coupons (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, inactive, expired] } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated coupons with usage counts }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/", adminOnly, couponController.listCoupons);

/**
 * @openapi
 * /api/v1/coupons/{id}:
 *   get:
 *     tags: [Coupons]
 *     summary: Get coupon details (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Coupon with usage count }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Coupon not found }
 */
router.get("/:id", adminOnly, couponController.getCoupon);

/**
 * @openapi
 * /api/v1/coupons/{id}/usages:
 *   get:
 *     tags: [Coupons]
 *     summary: Get coupon usage history (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *     responses:
 *       200: { description: Paginated usages with patient and order summary }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Coupon not found }
 */
router.get("/:id/usages", adminOnly, couponController.getUsages);

/**
 * @openapi
 * /api/v1/coupons/{id}/status:
 *   patch:
 *     tags: [Coupons]
 *     summary: Activate or deactivate a coupon (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateCouponStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Coupon not found }
 *       409: { description: Already in that status or changed concurrently }
 */
router.patch(
  "/:id/status",
  adminOnly,
  validate(updateCouponStatusSchema),
  couponController.updateStatus,
);

/**
 * @openapi
 * /api/v1/coupons/{id}:
 *   patch:
 *     tags: [Coupons]
 *     summary: Update a coupon (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateCouponRequest' }
 *     responses:
 *       200: { description: Coupon updated }
 *       400: { description: Validation error or no fields or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Coupon not found }
 *       409: { description: Code already exists or locked field changed on a used coupon }
 */
router.patch(
  "/:id",
  adminOnly,
  validate(updateCouponSchema),
  couponController.updateCoupon,
);

/**
 * @openapi
 * /api/v1/coupons/{id}:
 *   delete:
 *     tags: [Coupons]
 *     summary: Delete a coupon that has no usages (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Coupon deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Coupon not found }
 *       409: { description: Coupon has usages }
 */
router.delete("/:id", adminOnly, couponController.deleteCoupon);

export default router;