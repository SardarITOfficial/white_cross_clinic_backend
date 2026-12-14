import * as yup from "yup";

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     PatientRegisterRequest:
 *       type: object
 *       required: [firstName, lastName, email, password, confirmPassword]
 *       properties:
 *         firstName: { type: string, example: Jane }
 *         lastName: { type: string, example: Doe }
 *         email: { type: string, format: email, example: jane@example.com }
 *         phone: { type: string, example: "+441234567890" }
 *         password: { type: string, minLength: 8, example: Secret123 }
 *         confirmPassword: { type: string, example: Secret123 }
 *     CreateStaffRequest:
 *       type: object
 *       required: [firstName, lastName, email, password, roles]
 *       properties:
 *         firstName: { type: string }
 *         lastName: { type: string }
 *         email: { type: string, format: email }
 *         phone: { type: string }
 *         password: { type: string, minLength: 8 }
 *         roles:
 *           type: array
 *           items: { type: string, example: receptionist }
 *     LoginRequest:
 *       type: object
 *       required: [email, password]
 *       properties:
 *         email: { type: string, format: email }
 *         password: { type: string }
 *     TokenRequest:
 *       type: object
 *       required: [token]
 *       properties:
 *         token: { type: string }
 *     RefreshTokenRequest:
 *       type: object
 *       required: [refreshToken]
 *       properties:
 *         refreshToken: { type: string }
 *     ForgotPasswordRequest:
 *       type: object
 *       required: [email]
 *       properties:
 *         email: { type: string, format: email }
 *     ResetPasswordRequest:
 *       type: object
 *       required: [token, password, confirmPassword]
 *       properties:
 *         token: { type: string }
 *         password: { type: string, minLength: 8 }
 *         confirmPassword: { type: string }
 */

const email = yup
  .string()
  .trim()
  .lowercase()
  .email("Invalid email format")
  .required("Email is required");

const password = yup
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .required("Password is required");

const name = (label: string) =>
  yup.string().trim().max(100).required(`${label} is required`);

const phone = yup.string().trim().max(30).optional();

const confirmPassword = yup
  .string()
  .oneOf([yup.ref("password")], "Passwords do not match")
  .required("Confirm password is required");

export const registerPatientSchema = yup.object({
  firstName: name("First name"),
  lastName: name("Last name"),
  email,
  phone,
  password,
  confirmPassword,
});

export const createStaffSchema = yup.object({
  firstName: name("First name"),
  lastName: name("Last name"),
  email,
  phone,
  password,
  roles: yup
    .array()
    .of(yup.string().trim().required())
    .min(1, "At least one role is required")
    .required("Roles are required"),
});

export const loginSchema = yup.object({
  email,
  password: yup.string().required("Password is required"),
});

export const tokenSchema = yup.object({
  token: yup.string().required("Token is required"),
});

export const refreshTokenSchema = yup.object({
  refreshToken: yup.string().required("Refresh token is required"),
});

export const forgotPasswordSchema = yup.object({ email });

export const resetPasswordSchema = yup.object({
  token: yup.string().required("Token is required"),
  password,
  confirmPassword,
});