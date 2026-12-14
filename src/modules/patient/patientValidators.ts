import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     UpdatePatientRequest:
 *       type: object
 *       properties:
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         phone: { type: string, nullable: true }
 *         dateOfBirth: { type: string, format: date, nullable: true }
 *         gender: { type: string, nullable: true }
 *         profileImage: { type: string, format: uri, nullable: true }
 *     AddressRequest:
 *       type: object
 *       required: [addressLine1, city, postcode, country]
 *       properties:
 *         addressLine1: { type: string }
 *         addressLine2: { type: string, nullable: true }
 *         city: { type: string }
 *         postcode: { type: string }
 *         country: { type: string }
 *         isDefault: { type: boolean }
 *     UpdateAddressRequest:
 *       type: object
 *       properties:
 *         addressLine1: { type: string }
 *         addressLine2: { type: string, nullable: true }
 *         city: { type: string }
 *         postcode: { type: string }
 *         country: { type: string }
 *         isDefault: { type: boolean }
 *     PatientStatusRequest:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [active, inactive, suspended] }
 */

const hasAtLeastOneField = (value: object | undefined): boolean =>
  Object.values(value ?? {}).some((field) => field !== undefined);

export const updatePatientSchema = yup
  .object({
    firstName: yup.string().trim().min(1).max(100),
    lastName: yup.string().trim().min(1).max(100),
    phone: yup.string().trim().max(30).nullable(),
    dateOfBirth: yup
      .date()
      .nullable()
      .test(
        "not-in-future",
        "Date of birth cannot be in the future",
        (value) => !value || value <= new Date(),
      ),
    gender: yup.string().trim().max(30).nullable(),
    profileImage: yup.string().trim().url("Invalid image URL").nullable(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const createAddressSchema = yup.object({
  addressLine1: yup.string().trim().max(255).required("Address line 1 is required"),
  addressLine2: yup.string().trim().max(255).nullable(),
  city: yup.string().trim().max(100).required("City is required"),
  postcode: yup.string().trim().max(20).required("Postcode is required"),
  country: yup.string().trim().max(100).required("Country is required"),
  isDefault: yup.boolean(),
});

export const updateAddressSchema = yup
  .object({
    addressLine1: yup.string().trim().min(1).max(255),
    addressLine2: yup.string().trim().max(255).nullable(),
    city: yup.string().trim().min(1).max(100),
    postcode: yup.string().trim().min(1).max(20),
    country: yup.string().trim().min(1).max(100),
    isDefault: yup.boolean(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const patientStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf(["active", "inactive", "suspended"], "Invalid status")
    .required("Status is required"),
});