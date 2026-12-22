import { Router } from "express";
import * as appointmentController from "./appointmentController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import { updateAppointmentStatusSchema } from "./appointmentValidators.js";

const router = Router();
const doctorOnly = requireRole("doctor");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/appointments/doctor:
 *   get:
 *     tags: [Appointments]
 *     summary: List the logged-in doctor's appointments for a date
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: date, required: true, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Appointments with summary counts }
 */
router.get("/doctor", doctorOnly, appointmentController.getMyAppointments);

/**
 * @openapi
 * /api/v1/appointments/{id}/status:
 *   patch:
 *     tags: [Appointments]
 *     summary: Update the status of the doctor's own appointment
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: string, enum: [waiting, in_consultation, consulted, cancelled] }
 *     responses:
 *       200: { description: Status updated }
 */
router.patch(
  "/:id/status",
  doctorOnly,
  validate(updateAppointmentStatusSchema),
  appointmentController.updateStatus,
);

export default router;