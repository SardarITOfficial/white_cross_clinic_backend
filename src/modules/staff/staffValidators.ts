import * as yup from "yup";

/**
 * @openapi
 * components:
 *   schemas:
 *     CreateStaffRequest:
 *       type: object
 *       required: [firstName, lastName, email, password, roles]
 *       properties:
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         email: { type: string, format: email }
 *         phone: { type: string }
 *         password: { type: string, format: password }
 *         roles: { type: array, items: { type: string }, example: [receptionist] }
 *         employeeId: { type: string, description: Required when any profile field is sent }
 *         designation: { type: string }
 *         department: { type: string }
 *         profileImage: { type: string, format: uri }
 *         joinedAt: { type: string, format: date }
 *     UpdateStaffRequest:
 *       type: object
 *       properties:
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         phone: { type: string, nullable: true }
 *         employeeId: { type: string }
 *         designation: { type: string, nullable: true }
 *         department: { type: string, nullable: true }
 *         profileImage: { type: string, format: uri, nullable: true }
 *         joinedAt: { type: string, format: date, nullable: true }
 *     StaffStatusRequest:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [active, inactive, suspended] }
 *     StaffRolesRequest:
 *       type: object
 *       required: [roles]
 *       properties:
 *         roles: { type: array, items: { type: string }, example: [receptionist] }
 */

const hasAtLeastOneField = (value: object | undefined): boolean =>
  Object.values(value ?? {}).some((field) => field !== undefined);

const roleNamesSchema = yup
  .array()
  .of(yup.string().trim().min(1).max(50).required())
  .min(1, "At least one role is required")
  .max(10, "Too many roles");

export const createStaffSchema = yup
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
    roles: roleNamesSchema.required("Roles are required"),
    employeeId: yup.string().trim().min(1).max(50),
    designation: yup.string().trim().max(100),
    department: yup.string().trim().max(100),
    profileImage: yup.string().trim().url("Invalid image URL"),
    joinedAt: yup.date(),
  })
  .test(
    "employee-id-required",
    "Employee ID is required when profile details are provided",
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

export const updateStaffSchema = yup
  .object({
    firstName: yup.string().trim().min(1).max(100),
    lastName: yup.string().trim().min(1).max(100),
    phone: yup.string().trim().max(30).nullable(),
    employeeId: yup.string().trim().min(1).max(50),
    designation: yup.string().trim().max(100).nullable(),
    department: yup.string().trim().max(100).nullable(),
    profileImage: yup.string().trim().url("Invalid image URL").nullable(),
    joinedAt: yup.date().nullable(),
  })
  .test("at-least-one", "At least one field is required", hasAtLeastOneField);

export const staffStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf(["active", "inactive", "suspended"], "Invalid status")
    .required("Status is required"),
});

export const staffRolesSchema = yup.object({
  roles: roleNamesSchema.required("Roles are required"),
});