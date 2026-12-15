import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreateCategoryRequest:
 *       type: object
 *       required: [name]
 *       properties:
 *         name: { type: string }
 *         slug: { type: string, description: Optional and generated from the name when omitted }
 *         description: { type: string, nullable: true }
 *         image: { type: string, format: uri, nullable: true }
 *         parentId: { type: string, format: uuid, nullable: true }
 *         sortOrder: { type: integer, minimum: 0 }
 *         isActive: { type: boolean }
 *     UpdateCategoryRequest:
 *       type: object
 *       properties:
 *         name: { type: string }
 *         slug: { type: string }
 *         description: { type: string, nullable: true }
 *         image: { type: string, format: uri, nullable: true }
 *         parentId: { type: string, format: uuid, nullable: true }
 *         sortOrder: { type: integer, minimum: 0 }
 *     CategoryStatusRequest:
 *       type: object
 *       required: [isActive]
 *       properties:
 *         isActive: { type: boolean }
 *     CategoryReorderRequest:
 *       type: object
 *       required: [sortOrder]
 *       properties:
 *         sortOrder: { type: integer, minimum: 0 }
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const hasAtLeastOneField = (value: object | undefined): boolean =>
  Object.values(value ?? {}).some((field) => field !== undefined);

export const createCategorySchema = yup.object({
  name: yup.string().trim().min(1).max(255).required("Name is required"),
  slug: yup
    .string()
    .trim()
    .lowercase()
    .max(255)
    .matches(SLUG_PATTERN, "Slug may contain only lowercase letters, numbers and hyphens"),
  description: yup.string().trim().max(5000).nullable(),
  image: yup.string().trim().url("Invalid image URL").nullable(),
  parentId: yup.string().uuid("Invalid parent id").nullable(),
  sortOrder: yup.number().integer().min(0).max(1_000_000),
  isActive: yup.boolean(),
});

export const updateCategorySchema = yup
  .object({
    name: yup.string().trim().min(1).max(255),
    slug: yup
      .string()
      .trim()
      .lowercase()
      .max(255)
      .matches(SLUG_PATTERN, "Slug may contain only lowercase letters, numbers and hyphens"),
    description: yup.string().trim().max(5000).nullable(),
    image: yup.string().trim().url("Invalid image URL").nullable(),
    parentId: yup.string().uuid("Invalid parent id").nullable(),
    sortOrder: yup.number().integer().min(0).max(1_000_000),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const categoryStatusSchema = yup.object({
  isActive: yup.boolean().required("isActive is required"),
});

export const categoryReorderSchema = yup.object({
  sortOrder: yup
    .number()
    .integer()
    .min(0)
    .max(1_000_000)
    .required("sortOrder is required"),
});