import { Router } from "express";
import * as conversationController from "./conversationController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requireRole,
} from "../../shared/middleware/authorize.js";
import {
  addParticipantSchema,
  sendMessageSchema,
  startConversationSchema,
  updateConversationStatusSchema,
} from "./conversationValidators.js";

const router = Router();
const staffOnly = requireRole("admin", "receptionist");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/conversations:
 *   post:
 *     tags: [Conversations]
 *     summary: Start a conversation with the first message (patient only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/StartConversationRequest' }
 *     responses:
 *       201: { description: Conversation created with status open }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.post(
  "/",
  requirePatient,
  validate(startConversationSchema),
  conversationController.startConversation,
);

/**
 * @openapi
 * /api/v1/conversations/my-conversations:
 *   get:
 *     tags: [Conversations]
 *     summary: List the patient's own conversations (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [open, closed, all] } }
 *     responses:
 *       200: { description: Paginated conversations with last message and unread count }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get(
  "/my-conversations",
  requirePatient,
  conversationController.getMyConversations,
);

/**
 * @openapi
 * /api/v1/conversations:
 *   get:
 *     tags: [Conversations]
 *     summary: List assigned and available conversations (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [open, closed, all], default: open } }
 *       - { in: query, name: scope, schema: { type: string, enum: [assigned, available, all], default: all } }
 *     responses:
 *       200: { description: Paginated conversations }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/", staffOnly, conversationController.listConversations);

/**
 * @openapi
 * /api/v1/conversations/{id}:
 *   get:
 *     tags: [Conversations]
 *     summary: Get conversation details (owning patient or staff participant; admin/receptionist for unassigned)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Conversation with patient and participants }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Conversation not found (also returned when access is not allowed) }
 */
router.get("/:id", conversationController.getConversation);

/**
 * @openapi
 * /api/v1/conversations/{id}/messages:
 *   get:
 *     tags: [Conversations]
 *     summary: Get message history, oldest first (participants)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *     responses:
 *       200: { description: Paginated messages }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Conversation not found }
 */
router.get("/:id/messages", conversationController.getMessages);

/**
 * @openapi
 * /api/v1/conversations/{id}/messages:
 *   post:
 *     tags: [Conversations]
 *     summary: Send a message (participants; an unassigned receptionist joins automatically)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/SendMessageRequest' }
 *     responses:
 *       201: { description: Message sent }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Conversation not found }
 *       409: { description: Conversation is closed }
 */
router.post(
  "/:id/messages",
  validate(sendMessageSchema),
  conversationController.sendMessage,
);

/**
 * @openapi
 * /api/v1/conversations/{id}/read:
 *   patch:
 *     tags: [Conversations]
 *     summary: Mark the other side's messages as read (participants)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Number of messages marked as read }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Staff member has not joined the conversation }
 *       404: { description: Conversation not found }
 */
router.patch("/:id/read", conversationController.markRead);

/**
 * @openapi
 * /api/v1/conversations/{id}/participants:
 *   post:
 *     tags: [Conversations]
 *     summary: Add a staff participant (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AddParticipantRequest' }
 *     responses:
 *       201: { description: Participant added }
 *       400: { description: Validation error or inactive staff or role not allowed }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Conversation or staff member not found }
 *       409: { description: Already a participant }
 */
router.post(
  "/:id/participants",
  staffOnly,
  validate(addParticipantSchema),
  conversationController.addParticipant,
);

/**
 * @openapi
 * /api/v1/conversations/{id}/participants/{staffId}:
 *   delete:
 *     tags: [Conversations]
 *     summary: Remove a staff participant (admin, receptionist who is a participant)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: staffId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Participant removed }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden or caller has not joined }
 *       404: { description: Conversation or participant not found }
 *       409: { description: Last participant of an open conversation }
 */
router.delete(
  "/:id/participants/:staffId",
  staffOnly,
  conversationController.removeParticipant,
);

/**
 * @openapi
 * /api/v1/conversations/{id}/status:
 *   patch:
 *     tags: [Conversations]
 *     summary: Open or close a conversation (admin, receptionist who is a participant)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateConversationStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden or caller has not joined }
 *       404: { description: Conversation not found }
 *       409: { description: Already in that status or changed concurrently }
 */
router.patch(
  "/:id/status",
  staffOnly,
  validate(updateConversationStatusSchema),
  conversationController.updateStatus,
);

export default router;