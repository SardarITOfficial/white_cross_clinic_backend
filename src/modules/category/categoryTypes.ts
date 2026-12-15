export interface CreateCategoryRequest {
  name: string;
  slug?: string | undefined;
  description?: string | null | undefined;
  image?: string | null | undefined;
  parentId?: string | null | undefined;
  sortOrder?: number | undefined;
  isActive?: boolean | undefined;
}

export interface NewCategoryData {
  id: string;
  name: string;
  slug: string;
  description?: string | null | undefined;
  image?: string | null | undefined;
  parentId?: string | null | undefined;
  sortOrder?: number | undefined;
  isActive?: boolean | undefined;
}

export interface UpdateCategoryInput {
  name?: string;
  slug?: string;
  description?: string | null;
  image?: string | null;
  parentId?: string | null;
  sortOrder?: number;
}