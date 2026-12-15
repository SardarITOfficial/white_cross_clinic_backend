import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  NewMedicalTestData,
  UpdateMedicalTestInput,
} from "./medicalTestTypes.js";

const categorySummary = {
  select: { id: true, name: true, slug: true },
} as const;

const testSelect = {
  id: true,
  categoryId: true,
  name: true,
  slug: true,
  testCode: true,
  shortDescription: true,
  description: true,
  preparationInstructions: true,
  sampleType: true,
  reportTime: true,
  price: true,
  compareAtPrice: true,
  image: true,
  isActive: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
  category: categorySummary,
} satisfies Prisma.MedicalTestSelect;

const listSelect = {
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
  isFeatured: true,
  category: categorySummary,
} satisfies Prisma.MedicalTestSelect;

export const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  category: { isActive: true, deletedAt: null },
} satisfies Prisma.MedicalTestWhereInput;

export const findPublicTestById = (id: string) =>
  db.medicalTest.findFirst({
    where: { id, ...PUBLIC_WHERE },
    select: testSelect,
  });

export const findTestById = (id: string) =>
  db.medicalTest.findFirst({
    where: { id, deletedAt: null },
    select: testSelect,
  });

export const listPublicTests = (
  where: Prisma.MedicalTestWhereInput,
  skip: number,
  take: number,
) =>
  db.medicalTest.findMany({
    where,
    select: listSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip,
    take,
  });

export const countTests = (where: Prisma.MedicalTestWhereInput) =>
  db.medicalTest.count({ where });

export const listFeaturedTests = (take: number) =>
  db.medicalTest.findMany({
    where: { ...PUBLIC_WHERE, isFeatured: true },
    select: listSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take,
  });

export const testSlugExists = async (
  slug: string,
  excludeId?: string,
): Promise<boolean> => {
  const count = await db.medicalTest.count({
    where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
  });
  return count > 0;
};

export const testCodeExists = async (
  testCode: string,
  excludeId?: string,
): Promise<boolean> => {
  const count = await db.medicalTest.count({
    where: { testCode, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
  });
  return count > 0;
};

export const createTest = (
  data: NewMedicalTestData,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const test = await tx.medicalTest.create({
      data,
      select: testSelect,
    });
    await tx.auditLog.create({ data: audit });
    return test;
  });

export const updateTest = (
  id: string,
  data: Partial<UpdateMedicalTestInput>,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const test = await tx.medicalTest.update({
      where: { id },
      data,
      select: testSelect,
    });
    await tx.auditLog.create({ data: audit });
    return test;
  });

export const setTestActive = (
  id: string,
  isActive: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const test = await tx.medicalTest.update({
      where: { id },
      data: { isActive },
      select: { id: true, isActive: true },
    });
    await tx.auditLog.create({ data: audit });
    return test;
  });

export const softDeleteTest = (
  id: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const test = await tx.medicalTest.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
      select: { id: true },
    });
    await tx.auditLog.create({ data: audit });
    return test;
  });