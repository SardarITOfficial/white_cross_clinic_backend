import { Router } from "express";
import * as notificationController from "./notificationController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import { sendNotificationSchema } from "./notificationValidators.js";

const router = Router();
const adminOnly = requireRole("admin");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/notifications/admin/history:
 *   get:
 *     tags: [Notifications]
 *     summary: Notification history across all recipients (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: recipientType, schema: { type: string, enum: [patient, staff] } }
 *       - { in: query, name: type, schema: { type: string } }
 *       - { in: query, name: isRead, schema: { type: boolean } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated notification history with recipient summary }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/admin/history", adminOnly, notificationController.getHistory);

/**
 * @openapi
 * /api/v1/notifications/admin/send:
 *   post:
 *     tags: [Notifications]
 *     summary: Send a notification to patients or staff (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/SendNotificationRequest' }
 *     responses:
 *       201: { description: Notifications created }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: A recipient was not found or is not active }
 */
router.post(
  "/admin/send",
  adminOnly,
  validate(sendNotificationSchema),
  notificationController.send,
);

/**
 * @openapi
 * /api/v1/notifications/unread-count:
 *   get:
 *     tags: [Notifications]
 *     summary: Get the caller's unread notification count
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Unread count }
 *       401: { description: Unauthenticated }
 */
router.get("/unread-count", notificationController.getUnreadCount);

/**
 * @openapi
 * /api/v1/notifications/read-all:
 *   patch:
 *     tags: [Notifications]
 *     summary: Mark all of the caller's notifications as read
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Number of notifications marked as read }
 *       401: { description: Unauthenticated }
 */
router.patch("/read-all", notificationController.markAllRead);

/**
 * @openapi
 * /api/v1/notifications:
 *   get:
 *     tags: [Notifications]
 *     summary: List the caller's own notifications
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: isRead, schema: { type: boolean } }
 *     responses:
 *       200: { description: Paginated notifications, newest first }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 */
router.get("/", notificationController.listMine);

/**
 * @openapi
 * /api/v1/notifications/{id}/read:
 *   patch:
 *     tags: [Notifications]
 *     summary: Mark one notification as read (owner only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Notification marked as read }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Notification not found (also returned for another user's notification) }
 */
router.patch("/:id/read", notificationController.markRead);

/**
 * @openapi
 * /api/v1/notifications/{id}:
 *   delete:
 *     tags: [Notifications]
 *     summary: Delete one notification (owner only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Notification deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Notification not found (also returned for another user's notification) }
 */
router.delete("/:id", notificationController.remove);

export default router;