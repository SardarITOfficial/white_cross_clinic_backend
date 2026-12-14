import { Router } from "express";
import * as staffController from "./staffController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import {
  createStaffSchema,
  staffRolesSchema,
  staffStatusSchema,
  updateStaffSchema,
} from "./staffValidators.js";

const router = Router();

router.use(authMiddleware);
router.use(requireRole("admin"));

/**
 * @openapi
 * /api/v1/admin/staff:
 *   post:
 *     tags: [Staff]
 *     summary: Create a staff account (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateStaffRequest' }
 *     responses:
 *       201: { description: Staff created }
 *       400: { description: Validation error, unknown role, or doctor role requested }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Email or employee ID already in use }
 */
router.post("/", validate(createStaffSchema), staffController.createStaff);

/**
 * @openapi
 * /api/v1/admin/staff:
 *   get:
 *     tags: [Staff]
 *     summary: List staff (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, inactive, suspended] } }
 *       - { in: query, name: role, schema: { type: string } }
 *     responses:
 *       200: { description: Paginated staff }
 *       400: { description: Invalid status filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/", staffController.listStaff);

/**
 * @openapi
 * /api/v1/admin/staff/{id}:
 *   get:
 *     tags: [Staff]
 *     summary: Get staff details (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Staff details with profile and roles }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Staff not found }
 */
router.get("/:id", staffController.getStaff);

/**
 * @openapi
 * /api/v1/admin/staff/{id}:
 *   patch:
 *     tags: [Staff]
 *     summary: Update staff details (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateStaffRequest' }
 *     responses:
 *       200: { description: Staff updated }
 *       400: { description: Validation error, invalid id, or employee ID missing for a new profile }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Staff not found }
 *       409: { description: Employee ID already in use }
 */
router.patch("/:id", validate(updateStaffSchema), staffController.updateStaff);

/**
 * @openapi
 * /api/v1/admin/staff/{id}/status:
 *   patch:
 *     tags: [Staff]
 *     summary: Change a staff member's status (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/StaffStatusRequest' }
 *     responses:
 *       200: { description: Status updated, sessions revoked when not active }
 *       400: { description: Validation error, invalid id, or own account }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Staff not found }
 */
router.patch(
  "/:id/status",
  validate(staffStatusSchema),
  staffController.changeStatus,
);

/**
 * @openapi
 * /api/v1/admin/staff/{id}/roles:
 *   patch:
 *     tags: [Staff]
 *     summary: Replace a staff member's roles (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/StaffRolesRequest' }
 *     responses:
 *       200: { description: Roles replaced }
 *       400: { description: Validation error, unknown role, or removing own admin role }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Staff not found }
 *       409: { description: Doctor role requires an existing doctor profile }
 */
router.patch(
  "/:id/roles",
  validate(staffRolesSchema),
  staffController.changeRoles,
);

/**
 * @openapi
 * /api/v1/admin/staff/{id}:
 *   delete:
 *     tags: [Staff]
 *     summary: Remove a staff account (soft delete, admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Staff removed and sessions revoked }
 *       400: { description: Invalid id or own account }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Staff not found }
 */
router.delete("/:id", staffController.deleteStaff);

export default router;