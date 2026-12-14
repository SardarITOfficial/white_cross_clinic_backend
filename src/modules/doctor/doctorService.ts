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
import * as authRepository from "../auth/authRepository.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as staffRepository from "../staff/staffRepository.js";
import type { NewStaffProfile } from "../staff/staffTypes.js";
import * as doctorRepository from "./doctorRepository.js";
import type { DoctorFilter } from "./doctorRepository.js";
import type {
  CreateDoctorRequest,
  DoctorListQuery,
  UpdateDoctorInput,
} from "./doctorTypes.js";

const BCRYPT_ROUNDS = 10;
const DOCTOR_ROLE = "doctor";

const getExistingDoctor = async (id: string) => {
  assertUuid(id);
  const doctor = await doctorRepository.findDoctorById(id);
  if (!doctor) {
    throw new AppError("Doctor not found", 404);
  }
  return doctor;
};

export const listDoctors = async (
  query: DoctorListQuery,
  user: AuthenticatedUser,
) => {
  const isPatient = user.kind === "patient";

  if (
    !isPatient &&
    query.status &&
    !Object.values(AccountStatus).includes(query.status as AccountStatus)
  ) {
    throw new AppError("Invalid status filter", 400);
  }

  const filter: DoctorFilter = { search: query.search };
  if (isPatient) {
    filter.status = AccountStatus.active;
  } else if (query.status) {
    filter.status = query.status as AccountStatus;
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    isPatient
      ? doctorRepository.listPublicDoctors(filter, skip, query.limit)
      : doctorRepository.listDoctors(filter, skip, query.limit),
    doctorRepository.countDoctors(filter),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

export const getDoctor = async (id: string, user: AuthenticatedUser) => {
  if (user.kind !== "patient") {
    return getExistingDoctor(id);
  }

  assertUuid(id);
  const doctor = await doctorRepository.findPublicDoctorById(id);
  if (!doctor) {
    throw new AppError("Doctor not found", 404);
  }
  return doctor;
};

export const createDoctor = async (
  data: CreateDoctorRequest,
  actor: AuditActor,
) => {
  if (await authRepository.staffEmailExists(data.email)) {
    throw new AppError("Email already registered", 409);
  }

  const [role] = await authRepository.findRolesByNames([DOCTOR_ROLE]);
  if (!role) {
    throw new AppError("Doctor role is not configured", 500);
  }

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
    entityType: "doctor",
    entityId: id,
    newValues: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      licenseNumber: data.licenseNumber,
      specialization: data.specialization ?? null,
    },
  });

  try {
    return await doctorRepository.createDoctor(
      {
        id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        passwordHash,
      },
      {
        licenseNumber: data.licenseNumber,
        qualification: data.qualification,
        specialization: data.specialization,
        experienceYears: data.experienceYears,
        biography: data.biography,
      },
      profile,
      role.id,
      audit,
    );
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError(
        "Email, license number or employee ID already in use",
        409,
      );
    }
    throw error;
  }
};

export const updateDoctor = async (
  id: string,
  data: UpdateDoctorInput,
  actor: AuditActor,
) => {
  const existing = await getExistingDoctor(id);
  const changes = stripUndefined(data);
  const keys = Object.keys(changes);

  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "doctor",
    entityId: id,
    oldValues: toAuditValues({ ...(existing.doctorProfile ?? {}) }, keys),
    newValues: toAuditValues(changes, keys),
  });

  try {
    return await doctorRepository.updateDoctorProfile(id, changes, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("License number already in use", 409);
    }
    throw error;
  }
};

export const changeStatus = async (
  id: string,
  status: AccountStatus,
  actor: AuditActor,
) => {
  const existing = await getExistingDoctor(id);
  if (id === actor.staffId) {
    throw new AppError("You cannot change your own status", 400);
  }
  if (existing.status === status) {
    return { id, status };
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "doctor",
    entityId: id,
    oldValues: { status: existing.status },
    newValues: { status },
  });
  return staffRepository.setStaffStatus(id, status, audit);
};