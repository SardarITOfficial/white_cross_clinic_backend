import { db } from "../../config/database/index.js";
import type { AccountStatus, Prisma } from "../../../generated/prisma/client.js";
import type { NewStaffData, NewStaffProfile } from "../staff/staffTypes.js";
import type { NewDoctorProfile, UpdateDoctorInput } from "./doctorTypes.js";

export interface DoctorFilter {
  status?: AccountStatus;
  search?: string | undefined;
}

const DOCTOR_ROLE = "doctor";

const doctorSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  doctorProfile: {
    select: {
      licenseNumber: true,
      qualification: true,
      specialization: true,
      experienceYears: true,
      biography: true,
    },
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
} satisfies Prisma.StaffSelect;

const publicDoctorSelect = {
  id: true,
  firstName: true,
  lastName: true,
  doctorProfile: {
    select: {
      qualification: true,
      specialization: true,
      experienceYears: true,
      biography: true,
    },
  },
} satisfies Prisma.StaffSelect;

const scopeFor = (id?: string): Prisma.StaffWhereInput => ({
  ...(id ? { id } : {}),
  deletedAt: null,
  doctorProfile: { isNot: null },
  staffRoles: { some: { role: { name: DOCTOR_ROLE } } },
});

const buildWhere = (filter: DoctorFilter): Prisma.StaffWhereInput => {
  const where = scopeFor();
  if (filter.status) where.status = filter.status;
  if (filter.search) {
    where.OR = [
      { firstName: { contains: filter.search, mode: "insensitive" } },
      { lastName: { contains: filter.search, mode: "insensitive" } },
      {
        doctorProfile: {
          is: { specialization: { contains: filter.search, mode: "insensitive" } },
        },
      },
    ];
  }
  return where;
};

const ordering = [
  { firstName: "asc" },
  { lastName: "asc" },
] satisfies Prisma.StaffOrderByWithRelationInput[];

export const findDoctorById = (id: string) =>
  db.staff.findFirst({ where: scopeFor(id), select: doctorSelect });

export const findPublicDoctorById = (id: string) =>
  db.staff.findFirst({
    where: { ...scopeFor(id), status: "active" },
    select: publicDoctorSelect,
  });

export const listDoctors = (filter: DoctorFilter, skip: number, take: number) =>
  db.staff.findMany({
    where: buildWhere(filter),
    select: doctorSelect,
    orderBy: ordering,
    skip,
    take,
  });

export const listPublicDoctors = (
  filter: DoctorFilter,
  skip: number,
  take: number,
) =>
  db.staff.findMany({
    where: buildWhere(filter),
    select: publicDoctorSelect,
    orderBy: ordering,
    skip,
    take,
  });

export const countDoctors = (filter: DoctorFilter) =>
  db.staff.count({ where: buildWhere(filter) });

export const createDoctor = (
  data: NewStaffData,
  doctorProfile: NewDoctorProfile,
  profile: NewStaffProfile | undefined,
  roleId: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const doctor = await tx.staff.create({
      data: {
        ...data,
        staffRoles: { create: [{ roleId }] },
        doctorProfile: { create: doctorProfile },
        ...(profile ? { profile: { create: profile } } : {}),
      },
      select: doctorSelect,
    });
    await tx.auditLog.create({ data: audit });
    return doctor;
  });

export const updateDoctorProfile = (
  id: string,
  data: UpdateDoctorInput,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    await tx.doctorProfile.update({ where: { staffId: id }, data });
    await tx.auditLog.create({ data: audit });
    return tx.staff.findUniqueOrThrow({
      where: { id },
      select: doctorSelect,
    });
  });