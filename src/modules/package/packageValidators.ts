import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreatePackageRequest:
 *       type: object
 *       required: [name, packageCode, price]
 *       properties:
 *         categoryId: { type: string, format: uuid, nullable: true }
 *         name: { type: string }
 *         slug: { type: string, description: Optional and generated from the name when omitted }
 *         packageCode: { type: string }
 *         shortDescription: { type: string, nullable: true }
 *         description: { type: string, nullable: true }
 *         preparationInstructions: { type: string, nullable: true }
 *         price: { type: number, minimum: 0 }
 *         compareAtPrice: { type: number, nullable: true, description: Must be greater than price }
 *         image: { type: string, format: uri, nullable: true }
 *         isActive: { type: boolean }
 *         isFeatured: { type: boolean }
 *     UpdatePackageRequest:
 *       type: object
 *       properties:
 *         categoryId: { type: string, format: uuid, nullable: true }
 *         name: { type: string }
 *         slug: { type: string }
 *         packageCode: { type: string }
 *         shortDescription: { type: string, nullable: true }
 *         description: { type: string, nullable: true }
 *         preparationInstructions: { type: string, nullable: true }
 *         price: { type: number, minimum: 0 }
 *         compareAtPrice: { type: number, nullable: true }
 *         image: { type: string, format: uri, nullable: true }
 *         isFeatured: { type: boolean }
 *     PackageStatusRequest:
 *       type: object
 *       required: [isActive]
 *       properties:
 *         isActive: { type: boolean }
 *     ReplacePackageTestsRequest:
 *       type: object
 *       required: [testIds]
 *       properties:
 *         testIds:
 *           type: array
 *           minItems: 1
 *           maxItems: 100
 *           items: { type: string, format: uuid }
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_PRICE = 99_999_999.99;
const MAX_PACKAGE_TESTS = 100;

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

export const createPackageSchema = yup.object({
  categoryId: yup.string().uuid("Invalid category id").nullable(),
  name: yup.string().trim().min(1).max(255).required("Name is required"),
  slug: slugField(),
  packageCode: yup.string().trim().min(1).max(100).required("Package code is required"),
  shortDescription: yup.string().trim().max(1000).nullable(),
  description: yup.string().trim().max(10000).nullable(),
  preparationInstructions: yup.string().trim().max(5000).nullable(),
  price: priceField().required("Price is required"),
  compareAtPrice: compareAtPriceField(),
  image: yup.string().trim().url("Invalid image URL").nullable(),
  isActive: yup.boolean(),
  isFeatured: yup.boolean(),
});

export const updatePackageSchema = yup
  .object({
    categoryId: yup.string().uuid("Invalid category id").nullable(),
    name: yup.string().trim().min(1).max(255),
    slug: slugField(),
    packageCode: yup.string().trim().min(1).max(100),
    shortDescription: yup.string().trim().max(1000).nullable(),
    description: yup.string().trim().max(10000).nullable(),
    preparationInstructions: yup.string().trim().max(5000).nullable(),
    price: priceField(),
    compareAtPrice: compareAtPriceField(),
    image: yup.string().trim().url("Invalid image URL").nullable(),
    isFeatured: yup.boolean(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const packageStatusSchema = yup.object({
  isActive: yup.boolean().required("isActive is required"),
});

export const replacePackageTestsSchema = yup.object({
  testIds: yup
    .array()
    .of(yup.string().uuid("Invalid test id").required())
    .min(1, "At least one test is required")
    .max(MAX_PACKAGE_TESTS, `At most ${MAX_PACKAGE_TESTS} tests allowed`)
    .test(
      "unique-ids",
      "Duplicate test ids are not allowed",
      (value) => !value || new Set(value).size === value.length,
    )
    .required("testIds is required"),
});