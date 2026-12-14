import { db } from "../../config/database/index.js";
import type { AccountStatus, Prisma } from "../../../generated/prisma/client.js";
import type {
  AddressInput,
  PatientData,
  ProfileData,
  UpdateAddressInput,
} from "./patientTypes.js";

const addressSelect = {
  id: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  postcode: true,
  country: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PatientAddressSelect;

const patientSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  emailVerifiedAt: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: { dateOfBirth: true, gender: true, profileImage: true },
  },
  addresses: {
    select: addressSelect,
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.PatientSelect;

const listSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
  createdAt: true,
} satisfies Prisma.PatientSelect;

export const findPatientById = (id: string) =>
  db.patient.findFirst({
    where: { id, deletedAt: null },
    select: patientSelect,
  });

export const listPatients = (
  where: Prisma.PatientWhereInput,
  skip: number,
  take: number,
) =>
  db.patient.findMany({
    where,
    select: listSelect,
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

export const countPatients = (where: Prisma.PatientWhereInput) =>
  db.patient.count({ where });

export const updatePatient = (
  id: string,
  patientData: PatientData,
  profileData: ProfileData,
) =>
  db.$transaction(async (tx) => {
    if (Object.keys(patientData).length > 0) {
      await tx.patient.update({ where: { id }, data: patientData });
    }
    if (Object.keys(profileData).length > 0) {
      await tx.patientProfile.upsert({
        where: { patientId: id },
        update: profileData,
        create: { patientId: id, ...profileData },
      });
    }
    return tx.patient.findUniqueOrThrow({
      where: { id },
      select: patientSelect,
    });
  });

export const setPatientStatus = (id: string, status: AccountStatus) =>
  db.$transaction(async (tx) => {
    const patient = await tx.patient.update({
      where: { id },
      data: { status },
      select: { id: true, status: true },
    });
    if (status !== "active") {
      await tx.refreshToken.updateMany({
        where: { patientId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return patient;
  });

export const listAddresses = (patientId: string) =>
  db.patientAddress.findMany({
    where: { patientId },
    select: addressSelect,
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

export const countAddresses = (patientId: string) =>
  db.patientAddress.count({ where: { patientId } });

export const findAddress = (patientId: string, id: string) =>
  db.patientAddress.findFirst({
    where: { id, patientId },
    select: addressSelect,
  });

export const createAddress = (
  patientId: string,
  data: AddressInput,
  isDefault: boolean,
) =>
  db.$transaction(async (tx) => {
    if (isDefault) {
      await tx.patientAddress.updateMany({
        where: { patientId, isDefault: true },
        data: { isDefault: false },
      });
    }
    return tx.patientAddress.create({
      data: { ...data, patientId, isDefault },
      select: addressSelect,
    });
  });

export const updateAddress = (
  patientId: string,
  id: string,
  data: UpdateAddressInput,
) =>
  db.$transaction(async (tx) => {
    if (data.isDefault === true) {
      await tx.patientAddress.updateMany({
        where: { patientId, isDefault: true, NOT: { id } },
        data: { isDefault: false },
      });
    }
    return tx.patientAddress.update({
      where: { id },
      data,
      select: addressSelect,
    });
  });

export const deleteAddress = (id: string) =>
  db.patientAddress.delete({ where: { id } });