import { db } from "../../config/database/index.js";
import type { AuthTokenType } from "../../../generated/prisma/client.js";
import type { TokenOwner } from "./authTypes.js";

const patientSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  emailVerifiedAt: true,
  status: true,
  deletedAt: true,
  createdAt: true,
} as const;

const staffSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
  deletedAt: true,
  createdAt: true,
  staffRoles: {
    select: {
      role: {
        select: {
          name: true,
          rolePermissions: {
            select: { permission: { select: { name: true } } },
          },
        },
      },
    },
  },
} as const;

export const patientEmailExists = async (email: string): Promise<boolean> =>
  (await db.patient.findUnique({ where: { email }, select: { id: true } })) !==
  null;

export const staffEmailExists = async (email: string): Promise<boolean> =>
  (await db.staff.findUnique({ where: { email }, select: { id: true } })) !==
  null;

export const findPatientCredentials = (email: string) =>
  db.patient.findUnique({
    where: { email },
    select: {
      id: true,
      passwordHash: true,
      status: true,
      deletedAt: true,
      emailVerifiedAt: true,
    },
  });

export const findStaffCredentials = (email: string) =>
  db.staff.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, status: true, deletedAt: true },
  });

export const findPatientById = (id: string) =>
  db.patient.findUnique({ where: { id }, select: patientSelect });

export const findStaffById = (id: string) =>
  db.staff.findUnique({ where: { id }, select: staffSelect });

export const createPatient = (data: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  passwordHash: string;
}) => db.patient.create({ data, select: patientSelect });

export const findRolesByNames = (names: string[]) =>
  db.role.findMany({
    where: { name: { in: names } },
    select: { id: true, name: true },
  });

export const createStaff = (
  data: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    passwordHash: string;
  },
  roleIds: string[],
) =>
  db.staff.create({
    data: {
      ...data,
      staffRoles: { create: roleIds.map((roleId) => ({ roleId })) },
    },
    select: staffSelect,
  });

export const markPatientEmailVerified = (id: string) =>
  db.patient.update({
    where: { id },
    data: { emailVerifiedAt: new Date() },
    select: { id: true },
  });

export const updatePatientPassword = (id: string, passwordHash: string) =>
  db.patient.update({
    where: { id },
    data: { passwordHash },
    select: { id: true },
  });

export const updateStaffPassword = (id: string, passwordHash: string) =>
  db.staff.update({
    where: { id },
    data: { passwordHash },
    select: { id: true },
  });

export const createRefreshToken = (
  owner: TokenOwner,
  tokenHash: string,
  expiresAt: Date,
) => db.refreshToken.create({ data: { ...owner, tokenHash, expiresAt } });

export const findRefreshToken = (tokenHash: string) =>
  db.refreshToken.findUnique({ where: { tokenHash } });

export const revokeRefreshToken = async (id: string): Promise<number> => {
  const { count } = await db.refreshToken.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
};

export const revokeAllRefreshTokens = (owner: TokenOwner) =>
  db.refreshToken.updateMany({
    where: { ...owner, revokedAt: null },
    data: { revokedAt: new Date() },
  });

export const createAuthToken = (
  owner: TokenOwner,
  type: AuthTokenType,
  tokenHash: string,
  expiresAt: Date,
) => db.authToken.create({ data: { ...owner, type, tokenHash, expiresAt } });

export const consumeAuthToken = async (
  tokenHash: string,
  type: AuthTokenType,
) => {
  const token = await db.authToken.findUnique({ where: { tokenHash } });
  if (!token || token.type !== type || token.usedAt) return null;
  if (token.expiresAt < new Date()) return null;

  const { count } = await db.authToken.updateMany({
    where: { id: token.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1 ? token : null;
};