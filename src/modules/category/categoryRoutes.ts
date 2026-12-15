import { Router } from "express";
import * as categoryController from "./categoryController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import {
  categoryReorderSchema,
  categoryStatusSchema,
  createCategorySchema,
  updateCategorySchema,
} from "./categoryValidators.js";

const router = Router();

/**
 * @openapi
 * /api/v1/categories:
 *   get:
 *     tags: [Categories]
 *     summary: Get all active categories (public)
 *     responses:
 *       200: { description: Flat list of active categories ordered by sort order }
 */
router.get("/", categoryController.listCategories);

/**
 * @openapi
 * /api/v1/categories/tree:
 *   get:
 *     tags: [Categories]
 *     summary: Get the nested category tree (public)
 *     responses:
 *       200: { description: Active categories nested under their parents }
 */
router.get("/tree", categoryController.getCategoryTree);

/**
 * @openapi
 * /api/v1/categories/{id}/children:
 *   get:
 *     tags: [Categories]
 *     summary: Get the direct subcategories of a category (public)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Active subcategories }
 *       400: { description: Invalid id }
 *       404: { description: Category not found }
 */
router.get("/:id/children", categoryController.getChildren);

/**
 * @openapi
 * /api/v1/categories/{id}:
 *   get:
 *     tags: [Categories]
 *     summary: Get category details (public)
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Category details with childrenCount }
 *       400: { description: Invalid id }
 *       404: { description: Category not found }
 */
router.get("/:id", categoryController.getCategory);

router.use(authMiddleware);
router.use(requireRole("admin"));

/**
 * @openapi
 * /api/v1/categories:
 *   post:
 *     tags: [Categories]
 *     summary: Create a category (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateCategoryRequest' }
 *     responses:
 *       201: { description: Category created }
 *       400: { description: Validation error or invalid parent }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       409: { description: Slug already in use }
 */
router.post("/", validate(createCategorySchema), categoryController.createCategory);

/**
 * @openapi
 * /api/v1/categories/{id}:
 *   patch:
 *     tags: [Categories]
 *     summary: Update a category (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateCategoryRequest' }
 *     responses:
 *       200: { description: Category updated }
 *       400: { description: Validation error or invalid parent or cycle }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Category not found }
 *       409: { description: Slug already in use }
 */
router.patch("/:id", validate(updateCategorySchema), categoryController.updateCategory);

/**
 * @openapi
 * /api/v1/categories/{id}/status:
 *   patch:
 *     tags: [Categories]
 *     summary: Activate or deactivate a category (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CategoryStatusRequest' }
 *     responses:
 *       200: { description: Status updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Category not found }
 */
router.patch(
  "/:id/status",
  validate(categoryStatusSchema),
  categoryController.changeCategoryStatus,
);

/**
 * @openapi
 * /api/v1/categories/{id}/reorder:
 *   patch:
 *     tags: [Categories]
 *     summary: Update the sort order of a category (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CategoryReorderRequest' }
 *     responses:
 *       200: { description: Sort order updated }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Category not found }
 */
router.patch(
  "/:id/reorder",
  validate(categoryReorderSchema),
  categoryController.reorderCategory,
);

/**
 * @openapi
 * /api/v1/categories/{id}:
 *   delete:
 *     tags: [Categories]
 *     summary: Delete a category (soft delete and admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Category deleted }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Forbidden }
 *       404: { description: Category not found }
 *       409: { description: Category still has subcategories or tests or packages }
 */
router.delete("/:id", categoryController.deleteCategory);

export default router;