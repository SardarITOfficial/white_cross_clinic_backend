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
import * as categoryRepository from "./categoryRepository.js";
import type {
  CreateCategoryRequest,
  UpdateCategoryInput,
} from "./categoryTypes.js";

type CategoryRecord = NonNullable<
  Awaited<ReturnType<typeof categoryRepository.findCategoryById>>
>;
type CategoryNode = CategoryRecord & { children: CategoryNode[] };

const MAX_ANCESTOR_WALK = 1000;

const getExistingCategory = async (id: string): Promise<CategoryRecord> => {
  assertUuid(id);
  const category = await categoryRepository.findCategoryById(id);
  if (!category) {
    throw new AppError("Category not found", 404);
  }
  return category;
};

const assertParentIsValid = async (
  categoryId: string | null,
  parentId: string,
): Promise<void> => {
  if (categoryId && parentId === categoryId) {
    throw new AppError("A category cannot be its own parent", 400);
  }

  let cursor: string | null = parentId;
  const visited = new Set<string>();
  while (cursor && visited.size < MAX_ANCESTOR_WALK) {
    if (categoryId && cursor === categoryId) {
      throw new AppError(
        "A category cannot be moved under its own descendant",
        400,
      );
    }
    visited.add(cursor);
    const node: CategoryRecord | null =
      await categoryRepository.findCategoryById(cursor);
    if (!node) {
      throw new AppError("Parent category not found", 400);
    }
    cursor = node.parentId;
  }
};

export const listCategories = () => categoryRepository.listPublicCategories();

export const getCategoryTree = async () => {
  const flat = await categoryRepository.listPublicCategories();
  const nodes = new Map<string, CategoryNode>(
    flat.map((category) => [category.id, { ...category, children: [] }]),
  );
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    if (!node.parentId) {
      roots.push(node);
    } else {
      nodes.get(node.parentId)?.children.push(node);
    }
  }
  return roots;
};

export const getCategory = async (id: string) => {
  assertUuid(id);
  const category = await categoryRepository.findPublicCategoryById(id);
  if (!category) {
    throw new AppError("Category not found", 404);
  }
  const { _count, ...rest } = category;
  return { ...rest, childrenCount: _count.children };
};

export const getChildren = async (id: string) => {
  assertUuid(id);
  const parent = await categoryRepository.findPublicCategoryById(id);
  if (!parent) {
    throw new AppError("Category not found", 404);
  }
  return categoryRepository.listPublicChildren(id);
};

export const createCategory = async (
  data: CreateCategoryRequest,
  actor: AuditActor,
) => {
  if (data.parentId) {
    await assertParentIsValid(null, data.parentId);
  }

  let slug: string;
  if (data.slug) {
    if (await categoryRepository.categorySlugExists(data.slug)) {
      throw new AppError("Slug already in use", 409);
    }
    slug = data.slug;
  } else {
    slug = await generateUniqueSlug(data.name, (candidate) =>
      categoryRepository.categorySlugExists(candidate),
    );
  }

  const id = crypto.randomUUID();
  const audit = buildAuditEntry(actor, {
    action: "CREATE",
    entityType: "category",
    entityId: id,
    newValues: toAuditValues(
      { name: data.name, slug, parentId: data.parentId ?? null },
      ["name", "slug", "parentId"],
    ),
  });

  try {
    return await categoryRepository.createCategory(
      {
        id,
        name: data.name,
        slug,
        description: data.description,
        image: data.image,
        parentId: data.parentId,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
      },
      audit,
    );
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug already in use", 409);
    }
    throw error;
  }
};

export const updateCategory = async (
  id: string,
  data: UpdateCategoryInput,
  actor: AuditActor,
) => {
  const existing = await getExistingCategory(id);
  const changes = stripUndefined(data);

  if (changes.parentId) {
    await assertParentIsValid(id, changes.parentId);
  }
  if (changes.slug && changes.slug !== existing.slug) {
    if (await categoryRepository.categorySlugExists(changes.slug, id)) {
      throw new AppError("Slug already in use", 409);
    }
  }

  const keys = Object.keys(changes);
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "category",
    entityId: id,
    oldValues: toAuditValues({ ...existing }, keys),
    newValues: toAuditValues(changes, keys),
  });

  try {
    return await categoryRepository.updateCategory(id, changes, audit);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Slug already in use", 409);
    }
    throw error;
  }
};

export const changeCategoryStatus = async (
  id: string,
  isActive: boolean,
  actor: AuditActor,
) => {
  const existing = await getExistingCategory(id);
  if (existing.isActive === isActive) {
    return { id, isActive };
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "category",
    entityId: id,
    oldValues: { isActive: existing.isActive },
    newValues: { isActive },
  });
  return categoryRepository.setCategoryActive(id, isActive, audit);
};

export const reorderCategory = async (
  id: string,
  sortOrder: number,
  actor: AuditActor,
) => {
  const existing = await getExistingCategory(id);
  if (existing.sortOrder === sortOrder) {
    return { id, sortOrder };
  }

  const audit = buildAuditEntry(actor, {
    action: "REORDER",
    entityType: "category",
    entityId: id,
    oldValues: { sortOrder: existing.sortOrder },
    newValues: { sortOrder },
  });
  return categoryRepository.setCategorySortOrder(id, sortOrder, audit);
};

export const deleteCategory = async (id: string, actor: AuditActor) => {
  const existing = await getExistingCategory(id);
  const dependents = await categoryRepository.countCategoryDependents(id);

  if (dependents.children > 0) {
    throw new AppError("Category has subcategories and cannot be deleted", 409);
  }
  if (dependents.tests > 0) {
    throw new AppError("Category has medical tests and cannot be deleted", 409);
  }
  if (dependents.packages > 0) {
    throw new AppError("Category has packages and cannot be deleted", 409);
  }

  const audit = buildAuditEntry(actor, {
    action: "DELETE",
    entityType: "category",
    entityId: id,
    oldValues: { name: existing.name, slug: existing.slug },
  });
  await categoryRepository.softDeleteCategory(id, audit);
};