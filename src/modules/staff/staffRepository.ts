import { db } from "../../config/database/index.js";
import type { AccountStatus, Prisma } from "../../../generated/prisma/client.js";
import type {
  NewStaffData,
  NewStaffProfile,
  ProfileData,
  StaffData,
} from "./staffTypes.js";

const staffSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  staffRoles: {
    select: { role: { select: { id: true, name: true } } },
  },
  profile: {
    select: {
      employeeId: true,
      designation: true,
      department: true,
      profileImage: true,
      joinedAt: true,
    },
  },
  doctorProfile: {
    select: {
      licenseNumber: true,
      qualification: true,
      specialization: true,
      experienceYears: true,
      biography: true,
    },
  },
} satisfies Prisma.StaffSelect;

const listSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
  createdAt: true,
  staffRoles: { select: { role: { select: { name: true } } } },
  profile: {
    select: { employeeId: true, designation: true, department: true },
  },
} satisfies Prisma.StaffSelect;

export const findStaffById = (id: string) =>
  db.staff.findFirst({ where: { id, deletedAt: null }, select: staffSelect });

export const listStaff = (
  where: Prisma.StaffWhereInput,
  skip: number,
  take: number,
) =>
  db.staff.findMany({
    where,
    select: listSelect,
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

export const countStaff = (where: Prisma.StaffWhereInput) =>
  db.staff.count({ where });

export const createStaff = (
  data: NewStaffData,
  profile: NewStaffProfile | undefined,
  roleIds: string[],
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const staff = await tx.staff.create({
      data: {
        ...data,
        staffRoles: { create: roleIds.map((roleId) => ({ roleId })) },
        ...(profile ? { profile: { create: profile } } : {}),
      },
      select: staffSelect,
    });
    await tx.auditLog.create({ data: audit });
    return staff;
  });

export const updateStaff = (
  id: string,
  staffData: StaffData,
  profileData: ProfileData,
  hasProfile: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    if (Object.keys(staffData).length > 0) {
      await tx.staff.update({ where: { id }, data: staffData });
    }
    if (Object.keys(profileData).length > 0) {
      if (hasProfile) {
        await tx.staffProfile.update({
          where: { staffId: id },
          data: profileData,
        });
      } else {
        await tx.staffProfile.create({
          data: {
            ...profileData,
            staffId: id,
            employeeId: profileData.employeeId as string,
          },
        });
      }
    }
    await tx.auditLog.create({ data: audit });
    return tx.staff.findUniqueOrThrow({ where: { id }, select: staffSelect });
  });

export const setStaffStatus = (
  id: string,
  status: AccountStatus,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const staff = await tx.staff.update({
      where: { id },
      data: { status },
      select: { id: true, status: true },
    });
    if (status !== "active") {
      await tx.refreshToken.updateMany({
        where: { staffId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await tx.auditLog.create({ data: audit });
    return staff;
  });

export const replaceStaffRoles = (
  id: string,
  roleIds: string[],
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    await tx.staffRole.deleteMany({ where: { staffId: id } });
    await tx.staffRole.createMany({
      data: roleIds.map((roleId) => ({ staffId: id, roleId })),
    });
    await tx.auditLog.create({ data: audit });
    return tx.staff.findUniqueOrThrow({ where: { id }, select: staffSelect });
  });

export const softDeleteStaff = (
  id: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const staff = await tx.staff.update({
      where: { id },
      data: { deletedAt: new Date(), status: "inactive" },
      select: { id: true },
    });
    await tx.refreshToken.updateMany({
      where: { staffId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({ data: audit });
    return staff;
  });