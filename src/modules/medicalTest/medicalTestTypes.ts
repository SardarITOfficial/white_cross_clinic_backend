export interface CreateMedicalTestRequest {
  categoryId: string;
  name: string;
  slug?: string | undefined;
  testCode: string;
  shortDescription?: string | null | undefined;
  description?: string | null | undefined;
  preparationInstructions?: string | null | undefined;
  sampleType?: string | null | undefined;
  reportTime?: string | null | undefined;
  price: number;
  compareAtPrice?: number | null | undefined;
  image?: string | null | undefined;
  isActive?: boolean | undefined;
  isFeatured?: boolean | undefined;
}

export interface NewMedicalTestData extends CreateMedicalTestRequest {
  id: string;
  slug: string;
}

export interface UpdateMedicalTestInput {
  categoryId?: string;
  name?: string;
  slug?: string;
  testCode?: string;
  shortDescription?: string | null;
  description?: string | null;
  preparationInstructions?: string | null;
  sampleType?: string | null;
  reportTime?: string | null;
  price?: number;
  compareAtPrice?: number | null;
  image?: string | null;
  isFeatured?: boolean;
}

export interface MedicalTestListQuery {
  page: number;
  limit: number;
  categoryId?: string | undefined;
}

export interface MedicalTestSearchQuery extends MedicalTestListQuery {
  q?: string | undefined;
}

export interface MedicalTestAlphabeticalQuery {
  page: number;
  limit: number;
  letter?: string | undefined;
}