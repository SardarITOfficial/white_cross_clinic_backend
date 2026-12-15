import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreateMedicalTestRequest:
 *       type: object
 *       required: [categoryId, name, testCode, price]
 *       properties:
 *         categoryId: { type: string, format: uuid }
 *         name: { type: string }
 *         slug: { type: string, description: Optional and generated from the name when omitted }
 *         testCode: { type: string }
 *         shortDescription: { type: string, nullable: true }
 *         description: { type: string, nullable: true }
 *         preparationInstructions: { type: string, nullable: true }
 *         sampleType: { type: string, nullable: true }
 *         reportTime: { type: string, nullable: true }
 *         price: { type: number, minimum: 0 }
 *         compareAtPrice: { type: number, nullable: true, description: Must be greater than price }
 *         image: { type: string, format: uri, nullable: true }
 *         isActive: { type: boolean }
 *         isFeatured: { type: boolean }
 *     UpdateMedicalTestRequest:
 *       type: object
 *       properties:
 *         categoryId: { type: string, format: uuid }
 *         name: { type: string }
 *         slug: { type: string }
 *         testCode: { type: string }
 *         shortDescription: { type: string, nullable: true }
 *         description: { type: string, nullable: true }
 *         preparationInstructions: { type: string, nullable: true }
 *         sampleType: { type: string, nullable: true }
 *         reportTime: { type: string, nullable: true }
 *         price: { type: number, minimum: 0 }
 *         compareAtPrice: { type: number, nullable: true }
 *         image: { type: string, format: uri, nullable: true }
 *         isFeatured: { type: boolean }
 *     MedicalTestStatusRequest:
 *       type: object
 *       required: [isActive]
 *       properties:
 *         isActive: { type: boolean }
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_PRICE = 99_999_999.99;

const hasAtLeastOneField = (value: object | undefined): boolean =>
  Object.values(value ?? {}).some((field) => field !== undefined);

const hasMaxTwoDecimals = (value: number | null | undefined): boolean =>
  value === undefined || value === null || Number(value.toFixed(2)) === value;

const priceField = () =>
  yup
    .number()
    .min(0, "Price cannot be negative")
    .max(MAX_PRICE, "Price is too large")
    .test("max-2-decimals", "At most 2 decimal places allowed", hasMaxTwoDecimals);

const compareAtPriceField = () =>
  yup
    .number()
    .min(0, "Compare-at price cannot be negative")
    .max(MAX_PRICE, "Compare-at price is too large")
    .test("max-2-decimals", "At most 2 decimal places allowed", hasMaxTwoDecimals)
    .nullable();

const slugField = () =>
  yup
    .string()
    .trim()
    .lowercase()
    .max(255)
    .matches(SLUG_PATTERN, "Slug may contain only lowercase letters, numbers and hyphens");

export const createMedicalTestSchema = yup.object({
  categoryId: yup.string().uuid("Invalid category id").required("Category is required"),
  name: yup.string().trim().min(1).max(255).required("Name is required"),
  slug: slugField(),
  testCode: yup.string().trim().min(1).max(100).required("Test code is required"),
  shortDescription: yup.string().trim().max(1000).nullable(),
  description: yup.string().trim().max(10000).nullable(),
  preparationInstructions: yup.string().trim().max(5000).nullable(),
  sampleType: yup.string().trim().max(100).nullable(),
  reportTime: yup.string().trim().max(100).nullable(),
  price: priceField().required("Price is required"),
  compareAtPrice: compareAtPriceField(),
  image: yup.string().trim().url("Invalid image URL").nullable(),
  isActive: yup.boolean(),
  isFeatured: yup.boolean(),
});

export const updateMedicalTestSchema = yup
  .object({
    categoryId: yup.string().uuid("Invalid category id"),
    name: yup.string().trim().min(1).max(255),
    slug: slugField(),
    testCode: yup.string().trim().min(1).max(100),
    shortDescription: yup.string().trim().max(1000).nullable(),
    description: yup.string().trim().max(10000).nullable(),
    preparationInstructions: yup.string().trim().max(5000).nullable(),
    sampleType: yup.string().trim().max(100).nullable(),
    reportTime: yup.string().trim().max(100).nullable(),
    price: priceField(),
    compareAtPrice: compareAtPriceField(),
    image: yup.string().trim().url("Invalid image URL").nullable(),
    isFeatured: yup.boolean(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const medicalTestStatusSchema = yup.object({
  isActive: yup.boolean().required("isActive is required"),
});