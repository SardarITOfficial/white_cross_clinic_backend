import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { PUBLIC_WHERE as PUBLIC_TEST_WHERE } from "../medicalTest/medicalTestRepository.js";
import type {
  NewPackageData,
  UpdatePackageInput,
} from "./packageTypes.js";

const categorySummary = {
  select: { id: true, name: true, slug: true },
} as const;

const packageSelect = {
  id: true,
  categoryId: true,
  name: true,
  slug: true,
  packageCode: true,
  shortDescription: true,
  description: true,
  preparationInstructions: true,
  price: true,
  compareAtPrice: true,
  image: true,
  isActive: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
  category: categorySummary,
} satisfies Prisma.PackageSelect;

const listSelect = {
  id: true,
  categoryId: true,
  name: true,
  slug: true,
  packageCode: true,
  shortDescription: true,
  price: true,
  compareAtPrice: true,
  image: true,
  isFeatured: true,
  category: categorySummary,
} satisfies Prisma.PackageSelect;

const packageTestSelect = {
  id: true,
  categoryId: true,
  name: true,
  slug: true,
  testCode: true,
  shortDescription: true,
  sampleType: true,
  reportTime: true,
  price: true,
  compareAtPrice: true,
  image: true,
  isActive: true,
} satisfies Prisma.MedicalTestSelect;

export const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  OR: [
    { categoryId: null },
    { category: { isActive: true, deletedAt: null } },
  ],
} satisfies Prisma.PackageWhereInput;

export const findPublicPackageById = (id: string) =>
  db.package.findFirst({
    where: { id, ...PUBLIC_WHERE },
    select: packageSelect,
  });

export const findPackageById = (id: string) =>
  db.package.findFirst({
    where: { id, deletedAt: null },
    select: packageSelect,
  });

export const listPublicPackages = (
  where: Prisma.PackageWhereInput,
  skip: number,
  take: number,
) =>
  db.package.findMany({
    where,
    select: listSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip,
    take,
  });

export const countPackages = (where: Prisma.PackageWhereInput) =>
  db.package.count({ where });

export const listFeaturedPackages = (take: number) =>
  db.package.findMany({
    where: { ...PUBLIC_WHERE, isFeatured: true },
    select: listSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take,
  });

export const packageSlugExists = async (
  slug: string,
  excludeId?: string,
): Promise<boolean> => {
  const count = await db.package.count({
    where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
  });
  return count > 0;
};

export const packageCodeExists = async (
  packageCode: string,
  excludeId?: string,
): Promise<boolean> => {
  const count = await db.package.count({
    where: { packageCode, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
  });
  return count > 0;
};

export const createPackage = (
  data: NewPackageData,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const pkg = await tx.package.create({
      data,
      select: packageSelect,
    });
    await tx.auditLog.create({ data: audit });
    return pkg;
  });

export const updatePackage = (
  id: string,
  data: Partial<UpdatePackageInput>,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const pkg = await tx.package.update({
      where: { id },
      data,
      select: packageSelect,
    });
    await tx.auditLog.create({ data: audit });
    return pkg;
  });

export const setPackageActive = (
  id: string,
  isActive: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const pkg = await tx.package.update({
      where: { id },
      data: { isActive },
      select: { id: true, isActive: true },
    });
    await tx.auditLog.create({ data: audit });
    return pkg;
  });

export const softDeletePackage = (
  id: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const pkg = await tx.package.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
      select: { id: true },
    });
    await tx.auditLog.create({ data: audit });
    return pkg;
  });

/** Ids of existing, non-deleted medical tests among the given ids. */
export const findExistingTestIds = async (ids: string[]): Promise<string[]> => {
  const rows = await db.medicalTest.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { id: true },
  });
  return rows.map((row) => row.id);
};

export const listPackageTestIds = async (
  packageId: string,
): Promise<string[]> => {
  const rows = await db.packageTest.findMany({
    where: { packageId },
    select: { medicalTestId: true },
  });
  return rows.map((row) => row.medicalTestId);
};

const listTestsOfPackage = async (
  packageId: string,
  testWhere: Prisma.MedicalTestWhereInput,
) => {
  const rows = await db.packageTest.findMany({
    where: { packageId, medicalTest: testWhere },
    select: { medicalTest: { select: packageTestSelect } },
    orderBy: [{ medicalTest: { name: "asc" } }, { id: "asc" }],
  });
  return rows.map((row) => row.medicalTest);
};

export const listPublicPackageTests = (packageId: string) =>
  listTestsOfPackage(packageId, PUBLIC_TEST_WHERE);

export const listAllPackageTests = (packageId: string) =>
  listTestsOfPackage(packageId, { deletedAt: null });

export const replacePackageTests = (
  packageId: string,
  testIds: string[],
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    await tx.packageTest.deleteMany({ where: { packageId } });
    await tx.packageTest.createMany({
      data: testIds.map((medicalTestId) => ({ packageId, medicalTestId })),
    });
    await tx.auditLog.create({ data: audit });
  });