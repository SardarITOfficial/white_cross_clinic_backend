import { Router } from "express";
import * as doctorController from "./doctorController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatientOrRole,
  requireRole,
} from "../../shared/middleware/authorize.js";
import { staffStatusSchema } from "../staff/staffValidators.js";
import { createDoctorSchema, updateDoctorSchema } from "./doctorValidators.js";

const router = Router();

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/doctors:
 *   get:
 *     tags: [Doctors]
 *     summary: List doctors (admin, receptionist, patient; patients see active doctors and public fields only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, inactive, suspended] }, description: Ignored for patients }
 *     responses:
 *       200: { description: Paginated doctors }
 *       400: { description: Invalid status filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get(
  "/",
  requirePatientOrRole("admin", "receptionist"),
  doctorController.listDoctors,
);

/**
 * @openapi
 * /api/v1/doctors/{id}:
 *   get:
 *     tags: [Doctors]
 *     summary: Get doctor details (admin, receptionist, patient)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Doctor details }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Doctor not found }
 */
router.get(
  "/:id",
  requirePatientOrRole("admin", "receptionist"),
  doctorController.getDoctor,
);

/**
 * @openapi
 * /api/v1/doctors:
 *   post:
 *     tags: [Doctors]
 *     summary: Create a doctor account with profile (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateDoctorRequest' }
 *     responses:
 *       201: { description: Doctor created }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Email, license number or employee ID already in use }
 */
router.post(
  "/",
  requireRole("admin"),
  validate(createDoctorSchema),
  doctorController.createDoctor,
);

/**
 * @openapi
 * /api/v1/doctors/{id}:
 *   patch:
 *     tags: [Doctors]
 *     summary: Update a doctor's profile (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateDoctorRequest' }
 *     responses:
 *       200: { description: Doctor updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Doctor not found }
 *       409: { description: License number already in use }
 */
router.patch(
  "/:id",
  requireRole("admin"),
  validate(updateDoctorSchema),
  doctorController.updateDoctor,
);

/**
 * @openapi
 * /api/v1/doctors/{id}/status:
 *   patch:
 *     tags: [Doctors]
 *     summary: Change a doctor's status (admin only)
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
 *       404: { description: Doctor not found }
 */
router.patch(
  "/:id/status",
  requireRole("admin"),
  validate(staffStatusSchema),
  doctorController.changeStatus,
);

export default router;