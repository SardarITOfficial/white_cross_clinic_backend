import { Router } from "express";
import * as medicalTestController from "./medicalTestController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import {
  createMedicalTestSchema,
  medicalTestStatusSchema,
  updateMedicalTestSchema,
} from "./medicalTestValidators.js";

const router = Router();

/**
 * @openapi
 * /api/v1/medical-tests:
 *   get:
 *     tags: [Medical Tests]
 *     summary: List active medical tests (public)
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Paginated medical tests }
 *       400: { description: Invalid category id }
 */
router.get("/", medicalTestController.listTests);

/**
 * @openapi
 * /api/v1/medical-tests/featured:
 *   get:
 *     tags: [Medical Tests]
 *     summary: Get featured medical tests (public)
 *     parameters:
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: Featured medical tests }
 */
router.get("/featured", medicalTestController.getFeaturedTests);

/**
 * @openapi
 * /api/v1/medical-tests/alphabetical:
 *   get:
 *     tags: [Medical Tests]
 *     summary: Get the A-Z test listing sorted by name (public)
 *     parameters:
 *       - { in: query, name: letter, schema: { type: string, minLength: 1, maxLength: 1 } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: Paginated tests sorted by name }
 *       400: { description: Invalid letter }
 */
router.get("/alphabetical", medicalTestController.listAlphabetical);

/**
 * @openapi
 * /api/v1/medical-tests/search:
 *   get:
 *     tags: [Medical Tests]
 *     summary: Search medical tests by name or code or short description (public)
 *     parameters:
 *       - { in: query, name: q, required: true, schema: { type: string } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: Paginated search results }
 *       400: { description: Missing or invalid query }
 */
router.get("/search", medicalTestController.searchTests);

/**
 * @openapi
 * /api/v1/medical-tests/{id}:
 *   get:
 *     tags: [Medical Tests]
 *     summary: Get medical test details (public)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Medical test details }
 *       400: { description: Invalid id }
 *       404: { description: Medical test not found }
 */
router.get("/:id", medicalTestController.getTest);

router.use(authMiddleware);
router.use(requireRole("admin"));

/**
 * @openapi
 * /api/v1/medical-tests:
 *   post:
 *     tags: [Medical Tests]
 *     summary: Create a medical test (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateMedicalTestRequest' }
 *     responses:
 *       201: { description: Medical test created }
 *       400: { description: Validation error or invalid category or price rule }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Slug or test code already in use }
 */
router.post(
  "/",
  validate(createMedicalTestSchema),
  medicalTestController.createTest,
);

/**
 * @openapi
 * /api/v1/medical-tests/{id}:
 *   patch:
 *     tags: [Medical Tests]
 *     summary: Update a medical test (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateMedicalTestRequest' }
 *     responses:
 *       200: { description: Medical test updated }
 *       400: { description: Validation error or invalid category or price rule }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Medical test not found }
 *       409: { description: Slug or test code already in use }
 */
router.patch(
  "/:id",
  validate(updateMedicalTestSchema),
  medicalTestController.updateTest,
);

/**
 * @openapi
 * /api/v1/medical-tests/{id}/status:
 *   patch:
 *     tags: [Medical Tests]
 *     summary: Activate or deactivate a medical test (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/MedicalTestStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Medical test not found }
 */
router.patch(
  "/:id/status",
  validate(medicalTestStatusSchema),
  medicalTestController.changeTestStatus,
);

/**
 * @openapi
 * /api/v1/medical-tests/{id}:
 *   delete:
 *     tags: [Medical Tests]
 *     summary: Delete a medical test (soft delete and admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Medical test deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Medical test not found }
 */
router.delete("/:id", medicalTestController.deleteTest);

export default router;