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
import { generateUniqueSlug } from "../../shared/utils/slug.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import * as categoryRepository from "../category/categoryRepository.js";
import * as packageRepository from "./packageRepository.js";
import type {
  CreatePackageRequest,
  PackageListQuery,
  PackageSearchQuery,
  UpdatePackageInput,
} from "./packageTypes.js";

type PackageRecord = NonNullable<
  Awaited<ReturnType<typeof packageRepository.findPackageById>>
>;

const MAX_SEARCH_LENGTH = 100;

const getExistingPackage = async (id: string): Promise<PackageRecord> => {
  assertUuid(id);
  const pkg = await packageRepository.findPackageById(id);
  if (!pkg) {
    throw new AppError("Package not found", 404);
  }
  return pkg;
};

const assertCategoryUsable = async (categoryId: string): Promise<void> => {
  const category = await categoryRepository.findCategoryById(categoryId);
  if (!category) {
    throw new AppError("Category not found", 400);
  }
  if (!category.isActive) {
    throw new AppError("Category is not active", 400);
  }
};

const assertPriceRule = (
  price: number,
  compareAtPrice: number | null | undefined,
): void => {
  if (compareAtPrice !== null && compareAtPrice !== undefined) {
    if (compareAtPrice <= price) {
      throw new AppError(
        "Compare-at price must be greater than the price",
        400,
      );
    }
  }
};

const withPlainPrices = (source: Record<string, unknown>) => ({
  ...source,
  ...(source.price !== undefined && source.price !== null
    ? { price: Number(source.price) }
    : {}),
  ...(source.compareAtPrice !== undefined && source.compareAtPrice !== null
    ? { compareAtPrice: Number(source.compareAtPrice) }
    : {}),
});

const buildPagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const paginate = async (
  where: Prisma.PackageWhereInput,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    packageRepository.listPublicPackages(where, skip, limit),
    packageRepository.countPackages(where),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
};

export const listPackages = async (query: PackageListQuery) => {
  const where: Prisma.PackageWhereInput = { ...packageRepository.PUBLIC_WHERE };
  if (query.categoryId) {
    assertUuid(query.categoryId);
    where.categoryId = query.categoryId;
  }
  return paginate(where, query.page, query.limit);
};

export const getFeaturedPackages = (limit: number) =>
  packageRepository.listFeaturedPackages(limit);

export const searchPackages = async (query: PackageSearchQuery) => {
  if (!query.q) {
    throw new AppError("Search query is required", 400);
  }
  if (query.q.length > MAX_SEARCH_LENGTH) {
    throw new AppError("Search query is too long", 400);
  }

  // PUBLIC_WHERE already uses OR for category visibility, so search goes in AND.
  const where: Prisma.PackageWhereInput = {
    ...packageRepository.PUBLIC_WHERE,
    AND: [
      {
        OR: [
          { name: { contains: query.q, mode: "insensitive" } },
          { packageCode: { contains: query.q, mode: "insensitive" } },
          { shortDescription: { contains: query.q, mode: "insensitive" } },
        ],
      },
    ],
  };
  if (query.categoryId) {
    assertUuid(query.categoryId);
    where.categoryId = query.categoryId;
  }
  return paginate(where, query.page, query.limit);
};

export const getPackage = async (id: string) => {
  assertUuid(id);
  const pkg = await packageRepository.findPublicPackageById(id);
  if (!pkg) {
    throw new AppError("Package not found", 404);
  }
  return pkg;
};

export const getPackageTests = async (id: string) => {
  assertUuid(id);
  const pkg = await packageRepository.findPublicPackageById(id);
  if (!pkg) {
    throw new AppError("Package not found", 404);
  }
  return packageRepository.listPublicPackageTests(id);
};

export const createPackage = async (
  data: CreatePackageRequest,
  actor: AuditActor,
) => {
  if (data.categoryId) {
    await assertCategoryUsable(data.categoryId);
  }
  assertPriceRule(data.price, data.compareAtPrice);

  if (await packageRepository.packageCodeExists(data.packageCode)) {
    throw new AppError("Package code already in use", 409);
  }

  let slug: string;
  if (data.slug) {
    if (await packageRepository.packageSlugExists(data.slug)) {
      throw new AppError("Slug already in use", 409);
    }
    slug = data.slug;
  } else {
    slug = await generateUniqueSlug(data.name, (candidate) =>
      packageRepository.packageSlugExists(candidate),
    );
  }

  const id = crypto.randomUUID();
  const audit = buildAuditEntry(actor, {
    action: "CREATE",
    entityType: "package",
    entityId: id,
    newValues: toAuditValues(
      {
        name: data.name,
        slug,
        packageCode: data.packageCode,
        categoryId: data.categoryId,
        price: data.price,
      },
      ["name", "slug", "packageCode", "categoryId", "price"],
    ),
  });

  try {
    return await packageRepository.createPackage({ ...data, id, slug }, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug or package code already in use", 409);
    }
    throw error;
  }
};

export const updatePackage = async (
  id: string,
  data: UpdatePackageInput,
  actor: AuditActor,
) => {
  const existing = await getExistingPackage(id);
  const changes = stripUndefined(data);

  if (changes.categoryId && changes.categoryId !== existing.categoryId) {
    await assertCategoryUsable(changes.categoryId);
  }
  if (changes.slug && changes.slug !== existing.slug) {
    if (await packageRepository.packageSlugExists(changes.slug, id)) {
      throw new AppError("Slug already in use", 409);
    }
  }
  if (changes.packageCode && changes.packageCode !== existing.packageCode) {
    if (await packageRepository.packageCodeExists(changes.packageCode, id)) {
      throw new AppError("Package code already in use", 409);
    }
  }

  const effectivePrice = changes.price ?? Number(existing.price);
  const effectiveCompareAt =
    changes.compareAtPrice !== undefined
      ? changes.compareAtPrice
      : existing.compareAtPrice === null
        ? null
        : Number(existing.compareAtPrice);
  assertPriceRule(effectivePrice, effectiveCompareAt);

  const keys = Object.keys(changes);
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "package",
    entityId: id,
    oldValues: toAuditValues(withPlainPrices({ ...existing }), keys),
    newValues: toAuditValues(changes, keys),
  });

  try {
    return await packageRepository.updatePackage(id, changes, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug or package code already in use", 409);
    }
    throw error;
  }
};

export const changePackageStatus = async (
  id: string,
  isActive: boolean,
  actor: AuditActor,
) => {
  const existing = await getExistingPackage(id);
  if (existing.isActive === isActive) {
    return { id, isActive };
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "package",
    entityId: id,
    oldValues: { isActive: existing.isActive },
    newValues: { isActive },
  });
  return packageRepository.setPackageActive(id, isActive, audit);
};

export const replacePackageTests = async (
  id: string,
  testIds: string[],
  actor: AuditActor,
) => {
  await getExistingPackage(id);

  const uniqueIds = [...new Set(testIds)];
  uniqueIds.forEach((testId) => assertUuid(testId));

  const found = new Set(await packageRepository.findExistingTestIds(uniqueIds));
  const missing = uniqueIds.filter((testId) => !found.has(testId));
  if (missing.length > 0) {
    throw new AppError(`Medical tests not found: ${missing.join(", ")}`, 400);
  }

  const previousIds = await packageRepository.listPackageTestIds(id);
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "package",
    entityId: id,
    oldValues: { testIds: previousIds },
    newValues: { testIds: uniqueIds },
  });

  await packageRepository.replacePackageTests(id, uniqueIds, audit);
  return packageRepository.listAllPackageTests(id);
};

export const deletePackage = async (id: string, actor: AuditActor) => {
  const existing = await getExistingPackage(id);

  const audit = buildAuditEntry(actor, {
    action: "DELETE",
    entityType: "package",
    entityId: id,
    oldValues: { name: existing.name, packageCode: existing.packageCode },
  });
  await packageRepository.softDeletePackage(id, audit);
};