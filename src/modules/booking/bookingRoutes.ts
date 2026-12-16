import { Router } from "express";
import * as bookingController from "./bookingController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import {
  requirePatient,
  requirePatientOrRole,
  requireRole,
} from "../../shared/middleware/authorize.js";
import {
  createBookingSchema,
  updateBookingNotesSchema,
  updateBookingStatusSchema,
} from "./bookingValidators.js";

const router = Router();
const staffOnly = requireRole("admin", "receptionist");
const ownerOrStaff = requirePatientOrRole("admin", "receptionist");

router.use(authMiddleware);

/**
 * @openapi
 * /api/v1/bookings:
 *   post:
 *     tags: [Bookings]
 *     summary: Create a booking (patient only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateBookingRequest' }
 *     responses:
 *       201: { description: Booking created with status pending }
 *       400: { description: Validation error or booking date in the past }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: A selected test or package was not found or is unavailable }
 */
router.post(
  "/",
  requirePatient,
  validate(createBookingSchema),
  bookingController.createBooking,
);

/**
 * @openapi
 * /api/v1/bookings/my-bookings:
 *   get:
 *     tags: [Bookings]
 *     summary: List the patient's own bookings (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, confirmed, completed, cancelled, rejected] } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated bookings }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/my-bookings", requirePatient, bookingController.getMyBookings);

/**
 * @openapi
 * /api/v1/bookings/statistics:
 *   get:
 *     tags: [Bookings]
 *     summary: Booking statistics (admin, receptionist; totalValue is admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Counts by status, plus totalValue for admins }
 *       400: { description: Invalid date filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/statistics", staffOnly, bookingController.getStatistics);

/**
 * @openapi
 * /api/v1/bookings:
 *   get:
 *     tags: [Bookings]
 *     summary: List all bookings (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 50 } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, confirmed, completed, cancelled, rejected] } }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date } }
 *     responses:
 *       200: { description: Paginated bookings with patient summary }
 *       400: { description: Invalid filter }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 */
router.get("/", staffOnly, bookingController.listBookings);

/**
 * @openapi
 * /api/v1/bookings/{id}:
 *   get:
 *     tags: [Bookings]
 *     summary: Get booking details (owning patient, admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Booking with items }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Booking not found (also returned for another patient's booking) }
 */
router.get("/:id", ownerOrStaff, bookingController.getBooking);

/**
 * @openapi
 * /api/v1/bookings/{id}/items:
 *   get:
 *     tags: [Bookings]
 *     summary: Get booking items (owning patient, admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Booking items }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       404: { description: Booking not found }
 */
router.get("/:id/items", ownerOrStaff, bookingController.getBookingItems);

/**
 * @openapi
 * /api/v1/bookings/{id}/cancel:
 *   post:
 *     tags: [Bookings]
 *     summary: Cancel own booking (patient only; pending or confirmed bookings)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Booking cancelled }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Booking not found }
 *       409: { description: Booking is not in a cancellable status }
 */
router.post("/:id/cancel", requirePatient, bookingController.cancelBooking);

/**
 * @openapi
 * /api/v1/bookings/{id}/status:
 *   patch:
 *     tags: [Bookings]
 *     summary: Update booking status (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateBookingStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Booking not found }
 *       409: { description: Transition not allowed or status changed concurrently }
 */
router.patch(
  "/:id/status",
  staffOnly,
  validate(updateBookingStatusSchema),
  bookingController.updateStatus,
);

/**
 * @openapi
 * /api/v1/bookings/{id}/notes:
 *   patch:
 *     tags: [Bookings]
 *     summary: Update booking notes (admin, receptionist)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateBookingNotesRequest' }
 *     responses:
 *       200: { description: Notes updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Booking not found }
 */
router.patch(
  "/:id/notes",
  staffOnly,
  validate(updateBookingNotesSchema),
  bookingController.updateNotes,
);

export default router;