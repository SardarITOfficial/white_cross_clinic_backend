export interface CreatePackageRequest {
  categoryId?: string | null | undefined;
  name: string;
  slug?: string | undefined;
  packageCode: string;
  shortDescription?: string | null | undefined;
  description?: string | null | undefined;
  preparationInstructions?: string | null | undefined;
  price: number;
  compareAtPrice?: number | null | undefined;
  image?: string | null | undefined;
  isActive?: boolean | undefined;
  isFeatured?: boolean | undefined;
}

export interface NewPackageData extends CreatePackageRequest {
  id: string;
  slug: string;
}

export interface UpdatePackageInput {
  categoryId?: string | null;
  name?: string;
  slug?: string;
  packageCode?: string;
  shortDescription?: string | null;
  description?: string | null;
  preparationInstructions?: string | null;
  price?: number;
  compareAtPrice?: number | null;
  image?: string | null;
  isFeatured?: boolean;
}

export interface PackageListQuery {
  page: number;
  limit: number;
  categoryId?: string | undefined;
}

export interface PackageSearchQuery extends PackageListQuery {
  q?: string | undefined;
}

export interface ReplacePackageTestsRequest {
  testIds: string[];
}