import { Router } from "express";
import * as authController from "./authController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import {
  createStaffSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerPatientSchema,
  resetPasswordSchema,
  tokenSchema,
} from "./authValidators.js";

const router = Router();

/**
 * @openapi
 * /api/auth/patient/register:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Register a patient and send a verification email
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/PatientRegisterRequest' }
 *     responses:
 *       201: { description: Patient registered }
 *       400: { description: Validation error }
 *       409: { description: Email already registered }
 */
router.post(
  "/patient/register",
  validate(registerPatientSchema),
  authController.registerPatient,
);

/**
 * @openapi
 * /api/auth/patient/verify-email:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Verify a patient email with the emailed token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/TokenRequest' }
 *     responses:
 *       200: { description: Email verified }
 *       400: { description: Invalid or expired token }
 */
router.post(
  "/patient/verify-email",
  validate(tokenSchema),
  authController.verifyEmail,
);

/**
 * @openapi
 * /api/auth/patient/login:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Patient login
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LoginRequest' }
 *     responses:
 *       200: { description: Login successful, returns access and refresh tokens }
 *       401: { description: Invalid email or password }
 *       403: { description: Email not verified or account not active }
 */
router.post(
  "/patient/login",
  validate(loginSchema),
  authController.loginPatient,
);

/**
 * @openapi
 * /api/auth/patient/refresh:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Rotate a patient refresh token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RefreshTokenRequest' }
 *     responses:
 *       200: { description: New token pair }
 *       401: { description: Invalid, expired or reused refresh token }
 */
router.post(
  "/patient/refresh",
  validate(refreshTokenSchema),
  authController.refresh("patient"),
);

/**
 * @openapi
 * /api/auth/patient/logout:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Revoke a patient refresh token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RefreshTokenRequest' }
 *     responses:
 *       200: { description: Logged out }
 */
router.post(
  "/patient/logout",
  validate(refreshTokenSchema),
  authController.logout,
);

/**
 * @openapi
 * /api/auth/patient/forgot-password:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Request a patient password reset email
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ForgotPasswordRequest' }
 *     responses:
 *       200: { description: Always returns success }
 */
router.post(
  "/patient/forgot-password",
  validate(forgotPasswordSchema),
  authController.forgotPassword("patient"),
);

/**
 * @openapi
 * /api/auth/patient/reset-password:
 *   post:
 *     tags: [Auth - Patient]
 *     summary: Reset a patient password with the emailed token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ResetPasswordRequest' }
 *     responses:
 *       200: { description: Password reset }
 *       400: { description: Invalid or expired token }
 */
router.post(
  "/patient/reset-password",
  validate(resetPasswordSchema),
  authController.resetPassword("patient"),
);

/**
 * @openapi
 * /api/auth/staff/login:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Staff login
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/LoginRequest' }
 *     responses:
 *       200: { description: Login successful, returns tokens, roles and permissions }
 *       401: { description: Invalid email or password }
 *       403: { description: Account not active }
 */
router.post("/staff/login", validate(loginSchema), authController.loginStaff);

/**
 * @openapi
 * /api/auth/staff/refresh:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Rotate a staff refresh token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RefreshTokenRequest' }
 *     responses:
 *       200: { description: New token pair }
 *       401: { description: Invalid, expired or reused refresh token }
 */
router.post(
  "/staff/refresh",
  validate(refreshTokenSchema),
  authController.refresh("staff"),
);

/**
 * @openapi
 * /api/auth/staff/logout:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Revoke a staff refresh token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/RefreshTokenRequest' }
 *     responses:
 *       200: { description: Logged out }
 */
router.post(
  "/staff/logout",
  validate(refreshTokenSchema),
  authController.logout,
);

/**
 * @openapi
 * /api/auth/staff/forgot-password:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Request a staff password reset email
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ForgotPasswordRequest' }
 *     responses:
 *       200: { description: Always returns success }
 */
router.post(
  "/staff/forgot-password",
  validate(forgotPasswordSchema),
  authController.forgotPassword("staff"),
);

/**
 * @openapi
 * /api/auth/staff/reset-password:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Reset a staff password with the emailed token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ResetPasswordRequest' }
 *     responses:
 *       200: { description: Password reset }
 *       400: { description: Invalid or expired token }
 */
router.post(
  "/staff/reset-password",
  validate(resetPasswordSchema),
  authController.resetPassword("staff"),
);

/**
 * @openapi
 * /api/auth/staff:
 *   post:
 *     tags: [Auth - Staff]
 *     summary: Create a staff account with roles (admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/CreateStaffRequest' }
 *     responses:
 *       201: { description: Staff created }
 *       400: { description: Validation error or unknown role }
 *       401: { description: Unauthenticated }
 *       403: { description: Not an admin }
 *       409: { description: Email already registered }
 */
router.post(
  "/staff",
  authMiddleware,
  requireRole("admin"),
  validate(createStaffSchema),
  authController.createStaff,
);

/**
 * @openapi
 * /api/auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Get the authenticated account (patient or staff)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Current user }
 *       401: { description: Unauthenticated }
 */
router.get("/me", authMiddleware, authController.me);

export default router;