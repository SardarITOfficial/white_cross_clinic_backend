export interface UpdatePatientInput {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  dateOfBirth?: Date | null;
  gender?: string | null;
  profileImage?: string | null;
}

export type PatientData = Pick<
  UpdatePatientInput,
  "firstName" | "lastName" | "phone"
>;

export type ProfileData = Pick<
  UpdatePatientInput,
  "dateOfBirth" | "gender" | "profileImage"
>;

export interface AddressInput {
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  postcode: string;
  country: string;
  isDefault?: boolean;
}

export type UpdateAddressInput = Partial<AddressInput>;

export interface PatientListQuery {
  page: number;
  limit: number;
  search?: string;
  status?: string;
}