import { Router } from "express";
import * as patientController from "./patientController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requirePermission,
  requireRole,
} from "../../shared/middleware/authorize.js";
import {
  createAddressSchema,
  patientStatusSchema,
  updateAddressSchema,
  updatePatientSchema,
} from "./patientValidators.js";

const router = Router();

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/patients/me:
 *   get:
 *     tags: [Patients]
 *     summary: Get the authenticated patient's profile
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Patient profile with addresses }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/me", requirePatient, patientController.getMe);

/**
 * @openapi
 * /api/v1/patients/me:
 *   patch:
 *     tags: [Patients]
 *     summary: Update the authenticated patient's profile
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdatePatientRequest' }
 *     responses:
 *       200: { description: Profile updated }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.patch(
  "/me",
  requirePatient,
  validate(updatePatientSchema),
  patientController.updateMe,
);

/**
 * @openapi
 * /api/v1/patients/me/addresses:
 *   get:
 *     tags: [Patients]
 *     summary: List the authenticated patient's addresses
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: List of addresses }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/me/addresses", requirePatient, patientController.listMyAddresses);

/**
 * @openapi
 * /api/v1/patients/me/addresses:
 *   post:
 *     tags: [Patients]
 *     summary: Add an address
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AddressRequest' }
 *     responses:
 *       201: { description: Address added }
 *       400: { description: Validation error }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.post(
  "/me/addresses",
  requirePatient,
  validate(createAddressSchema),
  patientController.addMyAddress,
);

/**
 * @openapi
 * /api/v1/patients/me/addresses/{id}:
 *   patch:
 *     tags: [Patients]
 *     summary: Update an address
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateAddressRequest' }
 *     responses:
 *       200: { description: Address updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Address not found }
 */
router.patch(
  "/me/addresses/:id",
  requirePatient,
  validate(updateAddressSchema),
  patientController.updateMyAddress,
);

/**
 * @openapi
 * /api/v1/patients/me/addresses/{id}:
 *   delete:
 *     tags: [Patients]
 *     summary: Delete an address
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Address deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Address not found }
 */
router.delete(
  "/me/addresses/:id",
  requirePatient,
  patientController.deleteMyAddress,
);

/**
 * @openapi
 * /api/v1/patients:
 *   get:
 *     tags: [Patients]
 *     summary: List patients (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [active, inactive, suspended] } }
 *     responses:
 *       200: { description: Paginated patients }
 *       400: { description: Invalid status filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get(
  "/",
  requireRole("admin", "receptionist"),
  requirePermission("patients.read"),
  patientController.listPatients,
);

/**
 * @openapi
 * /api/v1/patients/{id}:
 *   get:
 *     tags: [Patients]
 *     summary: Get patient details (admin sees everything, receptionist a limited view)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Patient details }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Patient not found }
 */
router.get(
  "/:id",
  requireRole("admin", "receptionist"),
  requirePermission("patients.read"),
  patientController.getPatient,
);

/**
 * @openapi
 * /api/v1/patients/{id}:
 *   patch:
 *     tags: [Patients]
 *     summary: Update patient details (receptionist limited to name and phone)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdatePatientRequest' }
 *     responses:
 *       200: { description: Patient updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Patient not found }
 */
router.patch(
  "/:id",
  requireRole("admin", "receptionist"),
  requirePermission("patients.update"),
  validate(updatePatientSchema),
  patientController.updatePatient,
);

/**
 * @openapi
 * /api/v1/patients/{id}/status:
 *   patch:
 *     tags: [Patients]
 *     summary: Change a patient's status (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PatientStatusRequest' }
 *     responses:
 *       200: { description: Status updated, sessions revoked when not active }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Patient not found }
 */
router.patch(
  "/:id/status",
  requireRole("admin"),
  requirePermission("patients.status"),
  validate(patientStatusSchema),
  patientController.changeStatus,
);

export default router;