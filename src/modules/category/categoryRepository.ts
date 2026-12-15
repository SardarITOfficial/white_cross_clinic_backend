import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { NewCategoryData, UpdateCategoryInput } from "./categoryTypes.js";

const categorySelect = {
  id: true,
  parentId: true,
  name: true,
  slug: true,
  description: true,
  image: true,
  sortOrder: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CategorySelect;

const PUBLIC_WHERE = { deletedAt: null, isActive: true } as const;

const ORDER_BY = [
  { sortOrder: "asc" },
  { name: "asc" },
] satisfies Prisma.CategoryOrderByWithRelationInput[];

export const listPublicCategories = () =>
  db.category.findMany({
    where: PUBLIC_WHERE,
    select: categorySelect,
    orderBy: ORDER_BY,
  });

export const findPublicCategoryById = (id: string) =>
  db.category.findFirst({
    where: { id, ...PUBLIC_WHERE },
    select: {
      ...categorySelect,
      _count: { select: { children: { where: PUBLIC_WHERE } } },
    },
  });

export const listPublicChildren = (parentId: string) =>
  db.category.findMany({
    where: { parentId, ...PUBLIC_WHERE },
    select: categorySelect,
    orderBy: ORDER_BY,
  });

export const findCategoryById = (id: string) =>
  db.category.findFirst({
    where: { id, deletedAt: null },
    select: categorySelect,
  });

export const categorySlugExists = async (
  slug: string,
  excludeId?: string,
): Promise<boolean> => {
  const count = await db.category.count({
    where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
  });
  return count > 0;
};

export const countCategoryDependents = async (id: string) => {
  const [children, tests, packages] = await Promise.all([
    db.category.count({ where: { parentId: id, deletedAt: null } }),
    db.medicalTest.count({ where: { categoryId: id, deletedAt: null } }),
    db.package.count({ where: { categoryId: id, deletedAt: null } }),
  ]);
  return { children, tests, packages };
};

export const createCategory = (
  data: NewCategoryData,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const category = await tx.category.create({
      data,
      select: categorySelect,
    });
    await tx.auditLog.create({ data: audit });
    return category;
  });

export const updateCategory = (
  id: string,
  data: Partial<UpdateCategoryInput>,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const category = await tx.category.update({
      where: { id },
      data,
      select: categorySelect,
    });
    await tx.auditLog.create({ data: audit });
    return category;
  });

export const setCategoryActive = (
  id: string,
  isActive: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const category = await tx.category.update({
      where: { id },
      data: { isActive },
      select: { id: true, isActive: true },
    });
    await tx.auditLog.create({ data: audit });
    return category;
  });

export const setCategorySortOrder = (
  id: string,
  sortOrder: number,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const category = await tx.category.update({
      where: { id },
      data: { sortOrder },
      select: { id: true, sortOrder: true },
    });
    await tx.auditLog.create({ data: audit });
    return category;
  });

export const softDeleteCategory = (
  id: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const category = await tx.category.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
      select: { id: true },
    });
    await tx.auditLog.create({ data: audit });
    return category;
  });