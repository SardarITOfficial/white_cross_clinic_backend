import { Router } from "express";
import * as orderController from "./orderController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requirePatientOrRole,
  requireRole,
} from "../../shared/middleware/authorize.js";
import { checkoutSchema, updateOrderStatusSchema } from "./orderValidators.js";

const router = Router();
const adminOnly = requireRole("admin");
const staffOnly = requireRole("admin", "receptionist");
const ownerOrStaff = requirePatientOrRole("admin", "receptionist");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/orders/checkout:
 *   post:
 *     tags: [Orders]
 *     summary: Create an order from the active cart (patient only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CheckoutRequest' }
 *     responses:
 *       201: { description: Order created }
 *       400: { description: Validation error or empty cart }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: A cart item is unavailable }
 */
router.post(
  "/checkout",
  requirePatient,
  validate(checkoutSchema),
  orderController.checkout,
);

/**
 * @openapi
 * /api/v1/orders/my-orders:
 *   get:
 *     tags: [Orders]
 *     summary: List own orders (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, processing, completed, cancelled] } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated orders }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/my-orders", requirePatient, orderController.getMyOrders);

/**
 * @openapi
 * /api/v1/orders/statistics:
 *   get:
 *     tags: [Orders]
 *     summary: Order statistics (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Counts by status and paid revenue }
 *       400: { description: Invalid date filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/statistics", adminOnly, orderController.getStatistics);

/**
 * @openapi
 * /api/v1/orders:
 *   get:
 *     tags: [Orders]
 *     summary: List all orders (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, processing, completed, cancelled] } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated orders }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/", staffOnly, orderController.listOrders);

/**
 * @openapi
 * /api/v1/orders/{id}:
 *   get:
 *     tags: [Orders]
 *     summary: Get order details (owner, admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Order with items }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Order not found }
 */
router.get("/:id", ownerOrStaff, orderController.getOrder);

/**
 * @openapi
 * /api/v1/orders/{id}/items:
 *   get:
 *     tags: [Orders]
 *     summary: Get order items (owner, admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Order items }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Order not found }
 */
router.get("/:id/items", ownerOrStaff, orderController.getOrderItems);

/**
 * @openapi
 * /api/v1/orders/{id}/status:
 *   patch:
 *     tags: [Orders]
 *     summary: Update order status (admin)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateOrderStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Order not found }
 *       409: { description: Transition not allowed }
 */
router.patch(
  "/:id/status",
  adminOnly,
  validate(updateOrderStatusSchema),
  orderController.updateStatus,
);

export default router;
