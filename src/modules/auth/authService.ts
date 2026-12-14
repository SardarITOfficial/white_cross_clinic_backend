import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import env from "../../config/env.js";
import AppError from "../../shared/utils/AppError.js";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../../shared/utils/mailer.js";
import {
  AccountStatus,
  AuthTokenType,
} from "../../../generated/prisma/client.js";
import * as authRepository from "./authRepository.js";
import type {
  AccountKind,
  AuthenticatedUser,
  CreateStaffInput,
  LoginInput,
  RegisterPatientInput,
  TokenOwner,
  TokenPair,
} from "./authTypes.js";

const BCRYPT_ROUNDS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync("invalid-password", BCRYPT_ROUNDS);

type StaffRecord = NonNullable<
  Awaited<ReturnType<typeof authRepository.findStaffById>>
>;

const hashToken = (raw: string): string =>
  crypto.createHash("sha256").update(raw).digest("hex");

const generateRawToken = (): string => crypto.randomBytes(32).toString("hex");

const ownerOf = (kind: AccountKind, id: string): TokenOwner =>
  kind === "patient" ? { patientId: id } : { staffId: id };

const isDuplicateError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: string }).code === "P2002";

const assertActive = (account: {
  status: AccountStatus;
  deletedAt: Date | null;
}): void => {
  if (account.deletedAt || account.status !== AccountStatus.active) {
    throw new AppError("Account is not active", 403);
  }
};

const toStaffUser = (staff: StaffRecord): AuthenticatedUser => ({
  id: staff.id,
  kind: "staff",
  email: staff.email,
  firstName: staff.firstName,
  lastName: staff.lastName,
  roles: staff.staffRoles.map((item) => item.role.name),
  permissions: [
    ...new Set(
      staff.staffRoles.flatMap((item) =>
        item.role.rolePermissions.map((entry) => entry.permission.name),
      ),
    ),
  ],
});

const signAccessToken = (id: string, kind: AccountKind): string =>
  jwt.sign({ id, kind }, env.jwtSecret, {
    expiresIn: env.accessTokenExpiresIn as SignOptions["expiresIn"],
  });

const issueTokens = async (
  id: string,
  kind: AccountKind,
): Promise<TokenPair> => {
  const refreshToken = generateRawToken();
  await authRepository.createRefreshToken(
    ownerOf(kind, id),
    hashToken(refreshToken),
    new Date(Date.now() + env.refreshTokenExpiresInDays * DAY_MS),
  );
  return { accessToken: signAccessToken(id, kind), refreshToken };
};

export const resolveAuthenticatedUser = async (
  id: string,
  kind: AccountKind,
): Promise<AuthenticatedUser | null> => {
  if (kind === "patient") {
    const patient = await authRepository.findPatientById(id);
    if (
      !patient ||
      patient.deletedAt ||
      patient.status !== AccountStatus.active
    ) {
      return null;
    }
    return {
      id: patient.id,
      kind,
      email: patient.email,
      firstName: patient.firstName,
      lastName: patient.lastName,
      roles: [],
      permissions: [],
    };
  }

  const staff = await authRepository.findStaffById(id);
  if (!staff || staff.deletedAt || staff.status !== AccountStatus.active) {
    return null;
  }
  return toStaffUser(staff);
};

export const registerPatient = async (data: RegisterPatientInput) => {
  if (await authRepository.patientEmailExists(data.email)) {
    throw new AppError("Email already registered", 409);
  }

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  try {
    const patient = await authRepository.createPatient({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      phone: data.phone,
      passwordHash,
    });

    const rawToken = generateRawToken();
    await authRepository.createAuthToken(
      { patientId: patient.id },
      AuthTokenType.EMAIL_VERIFICATION,
      hashToken(rawToken),
      new Date(Date.now() + DAY_MS),
    );
    await sendVerificationEmail(patient.email, rawToken);

    return patient;
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Email already registered", 409);
    }
    throw error;
  }
};

export const verifyPatientEmail = async (token: string): Promise<void> => {
  const stored = await authRepository.consumeAuthToken(
    hashToken(token),
    AuthTokenType.EMAIL_VERIFICATION,
  );
  if (!stored || !stored.patientId) {
    throw new AppError("Invalid or expired token", 400);
  }
  await authRepository.markPatientEmailVerified(stored.patientId);
};

export const loginPatient = async (data: LoginInput) => {
  const credentials = await authRepository.findPatientCredentials(data.email);
  const matches = await bcrypt.compare(
    data.password,
    credentials?.passwordHash ?? DUMMY_HASH,
  );
  if (!credentials || !matches) {
    throw new AppError("Invalid email or password", 401);
  }

  assertActive(credentials);
  if (!credentials.emailVerifiedAt) {
    throw new AppError("Please verify your email before logging in", 403);
  }

  const user = await authRepository.findPatientById(credentials.id);
  const tokens = await issueTokens(credentials.id, "patient");
  return { user, ...tokens };
};

export const loginStaff = async (data: LoginInput) => {
  const credentials = await authRepository.findStaffCredentials(data.email);
  const matches = await bcrypt.compare(
    data.password,
    credentials?.passwordHash ?? DUMMY_HASH,
  );
  if (!credentials || !matches) {
    throw new AppError("Invalid email or password", 401);
  }

  assertActive(credentials);

  const staff = await authRepository.findStaffById(credentials.id);
  const tokens = await issueTokens(credentials.id, "staff");
  return { user: staff ? toStaffUser(staff) : null, ...tokens };
};

export const createStaff = async (data: CreateStaffInput) => {
  if (await authRepository.staffEmailExists(data.email)) {
    throw new AppError("Email already registered", 409);
  }

  const roleNames = [...new Set(data.roles)];
  const roles = await authRepository.findRolesByNames(roleNames);
  if (roles.length !== roleNames.length) {
    throw new AppError("One or more roles do not exist", 400);
  }

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  try {
    const staff = await authRepository.createStaff(
      {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        passwordHash,
      },
      roles.map((role) => role.id),
    );
    return toStaffUser(staff);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Email already registered", 409);
    }
    throw error;
  }
};

export const refreshSession = async (
  kind: AccountKind,
  rawToken: string,
): Promise<TokenPair> => {
  const stored = await authRepository.findRefreshToken(hashToken(rawToken));
  const ownerId = stored
    ? kind === "patient"
      ? stored.patientId
      : stored.staffId
    : null;
  if (!stored || !ownerId) {
    throw new AppError("Invalid refresh token", 401);
  }

  if (stored.revokedAt) {
    await authRepository.revokeAllRefreshTokens(ownerOf(kind, ownerId));
    throw new AppError("Refresh token has already been used", 401);
  }
  if (stored.expiresAt < new Date()) {
    throw new AppError("Refresh token expired", 401);
  }
  if ((await authRepository.revokeRefreshToken(stored.id)) !== 1) {
    throw new AppError("Invalid refresh token", 401);
  }
  if (!(await resolveAuthenticatedUser(ownerId, kind))) {
    throw new AppError("Account is not active", 401);
  }

  return issueTokens(ownerId, kind);
};

export const logout = async (rawToken: string): Promise<void> => {
  const stored = await authRepository.findRefreshToken(hashToken(rawToken));
  if (stored && !stored.revokedAt) {
    await authRepository.revokeRefreshToken(stored.id);
  }
};

export const forgotPassword = async (
  kind: AccountKind,
  email: string,
): Promise<void> => {
  const account =
    kind === "patient"
      ? await authRepository.findPatientCredentials(email)
      : await authRepository.findStaffCredentials(email);

  if (!account || account.deletedAt || account.status !== AccountStatus.active) {
    return;
  }

  const rawToken = generateRawToken();
  await authRepository.createAuthToken(
    ownerOf(kind, account.id),
    AuthTokenType.PASSWORD_RESET,
    hashToken(rawToken),
    new Date(Date.now() + RESET_TOKEN_TTL_MS),
  );
  await sendPasswordResetEmail(email, rawToken, kind);
};

export const resetPassword = async (
  kind: AccountKind,
  token: string,
  password: string,
): Promise<void> => {
  const stored = await authRepository.consumeAuthToken(
    hashToken(token),
    AuthTokenType.PASSWORD_RESET,
  );
  const ownerId = stored
    ? kind === "patient"
      ? stored.patientId
      : stored.staffId
    : null;
  if (!ownerId) {
    throw new AppError("Invalid or expired token", 400);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  if (kind === "patient") {
    await authRepository.updatePatientPassword(ownerId, passwordHash);
  } else {
    await authRepository.updateStaffPassword(ownerId, passwordHash);
  }
  await authRepository.revokeAllRefreshTokens(ownerOf(kind, ownerId));
};