import { Router } from "express";
import * as packageController from "./packageController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import {
  createPackageSchema,
  packageStatusSchema,
  replacePackageTestsSchema,
  updatePackageSchema,
} from "./packageValidators.js";

const router = Router();

/**
 * @openapi
 * /api/v1/packages:
 *   get:
 *     tags: [Packages]
 *     summary: List active packages (public)
 *     parameters:
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Paginated packages }
 *       400: { description: Invalid category id }
 */
router.get("/", packageController.listPackages);

/**
 * @openapi
 * /api/v1/packages/featured:
 *   get:
 *     tags: [Packages]
 *     summary: Get featured packages (public)
 *     parameters:
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: Featured packages }
 */
router.get("/featured", packageController.getFeaturedPackages);

/**
 * @openapi
 * /api/v1/packages/search:
 *   get:
 *     tags: [Packages]
 *     summary: Search packages by name or code or short description (public)
 *     parameters:
 *       - { in: query, name: q, required: true, schema: { type: string } }
 *       - { in: query, name: categoryId, schema: { type: string, format: uuid } }
 *       - { in: query, name: page, schema: { type: integer } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *     responses:
 *       200: { description: Paginated search results }
 *       400: { description: Missing or invalid query }
 */
router.get("/search", packageController.searchPackages);

/**
 * @openapi
 * /api/v1/packages/{id}/tests:
 *   get:
 *     tags: [Packages]
 *     summary: Get the medical tests included in a package (public)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Tests included in the package }
 *       400: { description: Invalid id }
 *       404: { description: Package not found }
 */
router.get("/:id/tests", packageController.getPackageTests);

/**
 * @openapi
 * /api/v1/packages/{id}:
 *   get:
 *     tags: [Packages]
 *     summary: Get package details (public)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Package details }
 *       400: { description: Invalid id }
 *       404: { description: Package not found }
 */
router.get("/:id", packageController.getPackage);

router.use(authMiddleware);
router.use(requireRole("admin"));

/**
 * @openapi
 * /api/v1/packages:
 *   post:
 *     tags: [Packages]
 *     summary: Create a package (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreatePackageRequest' }
 *     responses:
 *       201: { description: Package created }
 *       400: { description: Validation error or invalid category or price rule }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Slug or package code already in use }
 */
router.post("/", validate(createPackageSchema), packageController.createPackage);

/**
 * @openapi
 * /api/v1/packages/{id}:
 *   patch:
 *     tags: [Packages]
 *     summary: Update a package (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdatePackageRequest' }
 *     responses:
 *       200: { description: Package updated }
 *       400: { description: Validation error or invalid category or price rule }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Package not found }
 *       409: { description: Slug or package code already in use }
 */
router.patch(
  "/:id",
  validate(updatePackageSchema),
  packageController.updatePackage,
);

/**
 * @openapi
 * /api/v1/packages/{id}/status:
 *   patch:
 *     tags: [Packages]
 *     summary: Activate or deactivate a package (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PackageStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Package not found }
 */
router.patch(
  "/:id/status",
  validate(packageStatusSchema),
  packageController.changePackageStatus,
);

/**
 * @openapi
 * /api/v1/packages/{id}/tests:
 *   put:
 *     tags: [Packages]
 *     summary: Replace all tests in a package (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ReplacePackageTestsRequest' }
 *     responses:
 *       200: { description: Package tests replaced }
 *       400: { description: Validation error or unknown medical test id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Package not found }
 */
router.put(
  "/:id/tests",
  validate(replacePackageTestsSchema),
  packageController.replacePackageTests,
);

/**
 * @openapi
 * /api/v1/packages/{id}:
 *   delete:
 *     tags: [Packages]
 *     summary: Delete a package (soft delete and admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Package deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Package not found }
 */
router.delete("/:id", packageController.deletePackage);

export default router;