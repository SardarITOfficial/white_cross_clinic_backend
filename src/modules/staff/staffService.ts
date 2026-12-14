import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
  stripUndefined,
} from "../../shared/utils/serviceHelpers.js";
import {
  buildAuditEntry,
  toAuditValues,
  type AuditActor,
} from "../../shared/utils/audit.js";
import { AccountStatus } from "../../../generated/prisma/client.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import * as authRepository from "../auth/authRepository.js";
import * as staffRepository from "./staffRepository.js";
import type {
  CreateStaffRequest,
  NewStaffProfile,
  StaffListQuery,
  UpdateStaffInput,
} from "./staffTypes.js";

const BCRYPT_ROUNDS = 10;
const DOCTOR_ROLE = "doctor";
const ADMIN_ROLE = "admin";

type StaffRecord = NonNullable<
  Awaited<ReturnType<typeof staffRepository.findStaffById>>
>;

const withRoleNames = <T extends { staffRoles: { role: { name: string } }[] }>(
  staff: T,
) => {
  const { staffRoles, ...rest } = staff;
  return { ...rest, roles: staffRoles.map((item) => item.role.name) };
};

const getExistingStaff = async (id: string): Promise<StaffRecord> => {
  assertUuid(id);
  const staff = await staffRepository.findStaffById(id);
  if (!staff) {
    throw new AppError("Staff not found", 404);
  }
  return staff;
};

const splitUpdate = (data: UpdateStaffInput) => {
  const { employeeId, designation, department, profileImage, joinedAt, ...staffData } =
    data;
  return {
    staffData: stripUndefined(staffData),
    profileData: stripUndefined({
      employeeId,
      designation,
      department,
      profileImage,
      joinedAt,
    }),
  };
};

const resolveRoles = async (roleNames: string[]) => {
  const roles = await authRepository.findRolesByNames(roleNames);
  if (roles.length !== roleNames.length) {
    throw new AppError("One or more roles do not exist", 400);
  }
  return roles;
};

export const listStaff = async (query: StaffListQuery) => {
  if (
    query.status &&
    !Object.values(AccountStatus).includes(query.status as AccountStatus)
  ) {
    throw new AppError("Invalid status filter", 400);
  }

  const where: Prisma.StaffWhereInput = { deletedAt: null };
  if (query.status) where.status = query.status as AccountStatus;
  if (query.role) where.staffRoles = { some: { role: { name: query.role } } };
  if (query.search) {
    where.OR = [
      { firstName: { contains: query.search, mode: "insensitive" } },
      { lastName: { contains: query.search, mode: "insensitive" } },
      { email: { contains: query.search, mode: "insensitive" } },
      { phone: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    staffRepository.listStaff(where, skip, query.limit),
    staffRepository.countStaff(where),
  ]);

  return {
    items: items.map(withRoleNames),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getStaff = async (id: string) =>
  withRoleNames(await getExistingStaff(id));

export const createStaff = async (
  data: CreateStaffRequest,
  actor: AuditActor,
) => {
  const roleNames = [...new Set(data.roles)];
  if (roleNames.includes(DOCTOR_ROLE)) {
    throw new AppError(
      "Doctor accounts must be created through the doctors endpoint",
      400,
    );
  }
  if (await authRepository.staffEmailExists(data.email)) {
    throw new AppError("Email already registered", 409);
  }
  const roles = await resolveRoles(roleNames);

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const id = crypto.randomUUID();
  const profile: NewStaffProfile | undefined = data.employeeId
    ? {
        employeeId: data.employeeId,
        designation: data.designation,
        department: data.department,
        profileImage: data.profileImage,
        joinedAt: data.joinedAt,
      }
    : undefined;

  const audit = buildAuditEntry(actor, {
    action: "CREATE",
    entityType: "staff",
    entityId: id,
    newValues: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      roles: roleNames,
    },
  });

  try {
    const staff = await staffRepository.createStaff(
      {
        id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        passwordHash,
      },
      profile,
      roles.map((role) => role.id),
      audit,
    );
    return withRoleNames(staff);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Email or employee ID already in use", 409);
    }
    throw error;
  }
};

export const updateStaff = async (
  id: string,
  data: UpdateStaffInput,
  actor: AuditActor,
) => {
  const existing = await getExistingStaff(id);
  const { staffData, profileData } = splitUpdate(data);

  if (
    !existing.profile &&
    Object.keys(profileData).length > 0 &&
    !profileData.employeeId
  ) {
    throw new AppError(
      "Employee ID is required to create the staff profile",
      400,
    );
  }

  const changes = { ...staffData, ...profileData };
  const keys = Object.keys(changes);
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "staff",
    entityId: id,
    oldValues: toAuditValues({ ...existing, ...(existing.profile ?? {}) }, keys),
    newValues: toAuditValues(changes, keys),
  });

  try {
    const updated = await staffRepository.updateStaff(
      id,
      staffData,
      profileData,
      existing.profile !== null,
      audit,
    );
    return withRoleNames(updated);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Employee ID already in use", 409);
    }
    throw error;
  }
};

export const changeStatus = async (
  id: string,
  status: AccountStatus,
  actor: AuditActor,
) => {
  const existing = await getExistingStaff(id);
  if (id === actor.staffId) {
    throw new AppError("You cannot change your own status", 400);
  }
  if (existing.status === status) {
    return { id, status };
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "staff",
    entityId: id,
    oldValues: { status: existing.status },
    newValues: { status },
  });
  return staffRepository.setStaffStatus(id, status, audit);
};

export const changeRoles = async (
  id: string,
  roleInput: string[],
  actor: AuditActor,
) => {
  const existing = await getExistingStaff(id);
  const roleNames = [...new Set(roleInput)];

  if (id === actor.staffId && !roleNames.includes(ADMIN_ROLE)) {
    throw new AppError("You cannot remove your own admin role", 400);
  }
  const roles = await resolveRoles(roleNames);
  if (roleNames.includes(DOCTOR_ROLE) && !existing.doctorProfile) {
    throw new AppError(
      "Create the doctor profile through the doctors endpoint first",
      409,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "ROLES_CHANGE",
    entityType: "staff",
    entityId: id,
    oldValues: { roles: existing.staffRoles.map((item) => item.role.name) },
    newValues: { roles: roleNames },
  });
  const updated = await staffRepository.replaceStaffRoles(
    id,
    roles.map((role) => role.id),
    audit,
  );
  return withRoleNames(updated);
};

export const deleteStaff = async (id: string, actor: AuditActor) => {
  const existing = await getExistingStaff(id);
  if (id === actor.staffId) {
    throw new AppError("You cannot delete your own account", 400);
  }

  const audit = buildAuditEntry(actor, {
    action: "DELETE",
    entityType: "staff",
    entityId: id,
    oldValues: { email: existing.email, status: existing.status },
  });
  await staffRepository.softDeleteStaff(id, audit);
};