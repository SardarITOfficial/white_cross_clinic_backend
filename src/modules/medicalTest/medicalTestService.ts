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
import * as medicalTestRepository from "./medicalTestRepository.js";
import type {
  CreateMedicalTestRequest,
  MedicalTestAlphabeticalQuery,
  MedicalTestListQuery,
  MedicalTestSearchQuery,
  UpdateMedicalTestInput,
} from "./medicalTestTypes.js";

type TestRecord = NonNullable<
  Awaited<ReturnType<typeof medicalTestRepository.findTestById>>
>;

const MAX_SEARCH_LENGTH = 100;
const LETTER_PATTERN = /^[A-Za-z]$/;

const getExistingTest = async (id: string): Promise<TestRecord> => {
  assertUuid(id);
  const test = await medicalTestRepository.findTestById(id);
  if (!test) {
    throw new AppError("Medical test not found", 404);
  }
  return test;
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
  where: Prisma.MedicalTestWhereInput,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    medicalTestRepository.listPublicTests(where, skip, limit),
    medicalTestRepository.countTests(where),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
};

export const listTests = async (query: MedicalTestListQuery) => {
  const where: Prisma.MedicalTestWhereInput = {
    ...medicalTestRepository.PUBLIC_WHERE,
  };
  if (query.categoryId) {
    assertUuid(query.categoryId);
    where.categoryId = query.categoryId;
  }
  return paginate(where, query.page, query.limit);
};

export const getFeaturedTests = (limit: number) =>
  medicalTestRepository.listFeaturedTests(limit);

export const listAlphabetical = async (query: MedicalTestAlphabeticalQuery) => {
  const where: Prisma.MedicalTestWhereInput = {
    ...medicalTestRepository.PUBLIC_WHERE,
  };
  if (query.letter) {
    if (!LETTER_PATTERN.test(query.letter)) {
      throw new AppError("Letter must be a single A-Z character", 400);
    }
    where.name = { startsWith: query.letter, mode: "insensitive" };
  }
  return paginate(where, query.page, query.limit);
};

export const searchTests = async (query: MedicalTestSearchQuery) => {
  if (!query.q) {
    throw new AppError("Search query is required", 400);
  }
  if (query.q.length > MAX_SEARCH_LENGTH) {
    throw new AppError("Search query is too long", 400);
  }

  const where: Prisma.MedicalTestWhereInput = {
    ...medicalTestRepository.PUBLIC_WHERE,
    OR: [
      { name: { contains: query.q, mode: "insensitive" } },
      { testCode: { contains: query.q, mode: "insensitive" } },
      { shortDescription: { contains: query.q, mode: "insensitive" } },
    ],
  };
  if (query.categoryId) {
    assertUuid(query.categoryId);
    where.categoryId = query.categoryId;
  }
  return paginate(where, query.page, query.limit);
};

export const getTest = async (id: string) => {
  assertUuid(id);
  const test = await medicalTestRepository.findPublicTestById(id);
  if (!test) {
    throw new AppError("Medical test not found", 404);
  }
  return test;
};

export const createTest = async (
  data: CreateMedicalTestRequest,
  actor: AuditActor,
) => {
  await assertCategoryUsable(data.categoryId);
  assertPriceRule(data.price, data.compareAtPrice);

  if (await medicalTestRepository.testCodeExists(data.testCode)) {
    throw new AppError("Test code already in use", 409);
  }

  let slug: string;
  if (data.slug) {
    if (await medicalTestRepository.testSlugExists(data.slug)) {
      throw new AppError("Slug already in use", 409);
    }
    slug = data.slug;
  } else {
    slug = await generateUniqueSlug(data.name, (candidate) =>
      medicalTestRepository.testSlugExists(candidate),
    );
  }

  const id = crypto.randomUUID();
  const audit = buildAuditEntry(actor, {
    action: "CREATE",
    entityType: "medical_test",
    entityId: id,
    newValues: toAuditValues(
      {
        name: data.name,
        slug,
        testCode: data.testCode,
        categoryId: data.categoryId,
        price: data.price,
      },
      ["name", "slug", "testCode", "categoryId", "price"],
    ),
  });

  try {
    return await medicalTestRepository.createTest({ ...data, id, slug }, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug or test code already in use", 409);
    }
    throw error;
  }
};

export const updateTest = async (
  id: string,
  data: UpdateMedicalTestInput,
  actor: AuditActor,
) => {
  const existing = await getExistingTest(id);
  const changes = stripUndefined(data);

  if (changes.categoryId && changes.categoryId !== existing.categoryId) {
    await assertCategoryUsable(changes.categoryId);
  }
  if (changes.slug && changes.slug !== existing.slug) {
    if (await medicalTestRepository.testSlugExists(changes.slug, id)) {
      throw new AppError("Slug already in use", 409);
    }
  }
  if (changes.testCode && changes.testCode !== existing.testCode) {
    if (await medicalTestRepository.testCodeExists(changes.testCode, id)) {
      throw new AppError("Test code already in use", 409);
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
    entityType: "medical_test",
    entityId: id,
    oldValues: toAuditValues(withPlainPrices({ ...existing }), keys),
    newValues: toAuditValues(changes, keys),
  });

  try {
    return await medicalTestRepository.updateTest(id, changes, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug or test code already in use", 409);
    }
    throw error;
  }
};

export const changeTestStatus = async (
  id: string,
  isActive: boolean,
  actor: AuditActor,
) => {
  const existing = await getExistingTest(id);
  if (existing.isActive === isActive) {
    return { id, isActive };
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "medical_test",
    entityId: id,
    oldValues: { isActive: existing.isActive },
    newValues: { isActive },
  });
  return medicalTestRepository.setTestActive(id, isActive, audit);
};

export const deleteTest = async (id: string, actor: AuditActor) => {
  const existing = await getExistingTest(id);

  const audit = buildAuditEntry(actor, {
    action: "DELETE",
    entityType: "medical_test",
    entityId: id,
    oldValues: { name: existing.name, testCode: existing.testCode },
  });
  await medicalTestRepository.softDeleteTest(id, audit);
};