import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreateDoctorRequest:
 *       type: object
 *       required: [firstName, lastName, email, password, licenseNumber]
 *       properties:
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         email: { type: string, format: email }
 *         phone: { type: string }
 *         password: { type: string, format: password }
 *         licenseNumber: { type: string }
 *         qualification: { type: string }
 *         specialization: { type: string }
 *         experienceYears: { type: integer, minimum: 0 }
 *         biography: { type: string }
 *         employeeId: { type: string, description: Required when any staff profile field is sent }
 *         designation: { type: string }
 *         department: { type: string }
 *         profileImage: { type: string, format: uri }
 *         joinedAt: { type: string, format: date }
 *     UpdateDoctorRequest:
 *       type: object
 *       properties:
 *         licenseNumber: { type: string }
 *         qualification: { type: string, nullable: true }
 *         specialization: { type: string, nullable: true }
 *         experienceYears: { type: integer, minimum: 0, nullable: true }
 *         biography: { type: string, nullable: true }
 */

const hasAtLeastOneField = (value: object | undefined): boolean =>
  Object.values(value ?? {}).some((field) => field !== undefined);

export const createDoctorSchema = yup
  .object({
    firstName: yup.string().trim().min(1).max(100).required("First name is required"),
    lastName: yup.string().trim().min(1).max(100).required("Last name is required"),
    email: yup
      .string()
      .trim()
      .lowercase()
      .email("Invalid email")
      .max(255)
      .required("Email is required"),
    phone: yup.string().trim().max(30),
    password: yup
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters")
      .matches(/[a-z]/, "Password needs a lowercase letter")
      .matches(/[A-Z]/, "Password needs an uppercase letter")
      .matches(/\d/, "Password needs a number")
      .required("Password is required"),
    licenseNumber: yup
      .string()
      .trim()
      .min(1)
      .max(100)
      .required("License number is required"),
    qualification: yup.string().trim().max(2000),
    specialization: yup.string().trim().max(150),
    experienceYears: yup.number().integer().min(0).max(80),
    biography: yup.string().trim().max(5000),
    employeeId: yup.string().trim().min(1).max(50),
    designation: yup.string().trim().max(100),
    department: yup.string().trim().max(100),
    profileImage: yup.string().trim().url("Invalid image URL"),
    joinedAt: yup.date(),
  })
  .test(
    "employee-id-required",
    "Employee ID is required when staff profile details are provided",
    (value) => {
      if (!value) return true;
      const hasProfileField = [
        value.designation,
        value.department,
        value.profileImage,
        value.joinedAt,
      ].some((field) => field !== undefined);
      return !hasProfileField || Boolean(value.employeeId);
    },
  );

export const updateDoctorSchema = yup
  .object({
    licenseNumber: yup.string().trim().min(1).max(100),
    qualification: yup.string().trim().max(2000).nullable(),
    specialization: yup.string().trim().max(150).nullable(),
    experienceYears: yup.number().integer().min(0).max(80).nullable(),
    biography: yup.string().trim().max(5000).nullable(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);