export type AccountKind = "patient" | "staff";

export type TokenOwner = { patientId: string } | { staffId: string };

export interface AuthenticatedUser {
  id: string;
  kind: AccountKind;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
}

export interface AccessTokenPayload {
  id: string;
  kind: AccountKind;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface RegisterPatientInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
}

export interface CreateStaffInput {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  roles: string[];
}

export interface LoginInput {
  email: string;
  password: string;
}