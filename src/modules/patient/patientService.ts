import AppError from "../../shared/utils/AppError.js";
import { AccountStatus } from "../../../generated/prisma/client.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as patientRepository from "./patientRepository.js";
import type {
  AddressInput,
  PatientListQuery,
  UpdateAddressInput,
  UpdatePatientInput,
} from "./patientTypes.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PatientRecord = NonNullable<
  Awaited<ReturnType<typeof patientRepository.findPatientById>>
>;

const assertUuid = (id: string): void => {
  if (!UUID_PATTERN.test(id)) {
    throw new AppError("Invalid id", 400);
  }
};

const stripUndefined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<T>;

const splitUpdate = (data: UpdatePatientInput) => {
  const { dateOfBirth, gender, profileImage, ...patientData } = data;
  return {
    patientData: stripUndefined(patientData),
    profileData: stripUndefined({ dateOfBirth, gender, profileImage }),
  };
};

const isAdmin = (user: AuthenticatedUser): boolean =>
  user.roles.includes("admin");

const toStaffView = (patient: PatientRecord, user: AuthenticatedUser) => {
  if (isAdmin(user)) return patient;
  return {
    id: patient.id,
    firstName: patient.firstName,
    lastName: patient.lastName,
    email: patient.email,
    phone: patient.phone,
    status: patient.status,
    addresses: patient.addresses,
  };
};

const getExistingPatient = async (id: string): Promise<PatientRecord> => {
  assertUuid(id);
  const patient = await patientRepository.findPatientById(id);
  if (!patient) {
    throw new AppError("Patient not found", 404);
  }
  return patient;
};

export const getOwnProfile = async (patientId: string) => {
  const patient = await patientRepository.findPatientById(patientId);
  if (!patient) {
    throw new AppError("Patient not found", 404);
  }
  return patient;
};

export const updateOwnProfile = async (
  patientId: string,
  data: UpdatePatientInput,
) => {
  const { patientData, profileData } = splitUpdate(data);
  return patientRepository.updatePatient(patientId, patientData, profileData);
};

export const listOwnAddresses = (patientId: string) =>
  patientRepository.listAddresses(patientId);

export const addAddress = async (patientId: string, data: AddressInput) => {
  const existing = await patientRepository.countAddresses(patientId);
  const isDefault = data.isDefault === true || existing === 0;
  return patientRepository.createAddress(patientId, data, isDefault);
};

export const updateAddress = async (
  patientId: string,
  id: string,
  data: UpdateAddressInput,
) => {
  assertUuid(id);
  if (!(await patientRepository.findAddress(patientId, id))) {
    throw new AppError("Address not found", 404);
  }
  return patientRepository.updateAddress(patientId, id, data);
};

export const deleteAddress = async (patientId: string, id: string) => {
  assertUuid(id);
  if (!(await patientRepository.findAddress(patientId, id))) {
    throw new AppError("Address not found", 404);
  }
  await patientRepository.deleteAddress(id);
};

export const listPatients = async (query: PatientListQuery) => {
  if (
    query.status &&
    !Object.values(AccountStatus).includes(query.status as AccountStatus)
  ) {
    throw new AppError("Invalid status filter", 400);
  }

  const where: Prisma.PatientWhereInput = { deletedAt: null };
  if (query.status) where.status = query.status as AccountStatus;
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
    patientRepository.listPatients(where, skip, query.limit),
    patientRepository.countPatients(where),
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

export const getPatient = async (id: string, user: AuthenticatedUser) =>
  toStaffView(await getExistingPatient(id), user);

export const updatePatient = async (
  id: string,
  data: UpdatePatientInput,
  user: AuthenticatedUser,
) => {
  const { patientData, profileData } = splitUpdate(data);
  if (!isAdmin(user) && Object.keys(profileData).length > 0) {
    throw new AppError("You cannot edit profile details", 403);
  }

  await getExistingPatient(id);
  const updated = await patientRepository.updatePatient(
    id,
    patientData,
    profileData,
  );
  return toStaffView(updated, user);
};

export const changeStatus = async (id: string, status: AccountStatus) => {
  await getExistingPatient(id);
  return patientRepository.setPatientStatus(id, status);
};