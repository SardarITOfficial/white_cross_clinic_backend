export interface CreateStaffRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  roles: string[];
  employeeId?: string;
  designation?: string;
  department?: string;
  profileImage?: string;
  joinedAt?: Date;
}

export interface NewStaffData {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | undefined;
  passwordHash: string;
}

export interface NewStaffProfile {
  employeeId: string;
  designation?: string | undefined;
  department?: string | undefined;
  profileImage?: string | undefined;
  joinedAt?: Date | undefined;
}

export interface UpdateStaffInput {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  employeeId?: string;
  designation?: string | null;
  department?: string | null;
  profileImage?: string | null;
  joinedAt?: Date | null;
}

export type StaffData = Pick<
  UpdateStaffInput,
  "firstName" | "lastName" | "phone"
>;

export type ProfileData = Pick<
  UpdateStaffInput,
  "employeeId" | "designation" | "department" | "profileImage" | "joinedAt"
>;

export interface StaffListQuery {
  page: number;
  limit: number;
  search?: string | undefined;
  status?: string | undefined;
  role?: string | undefined;
}