export interface CreateDoctorRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  licenseNumber: string;
  qualification?: string;
  specialization?: string;
  experienceYears?: number;
  biography?: string;
  employeeId?: string;
  designation?: string;
  department?: string;
  profileImage?: string;
  joinedAt?: Date;
}

export interface NewDoctorProfile {
  licenseNumber: string;
  qualification?: string | undefined;
  specialization?: string | undefined;
  experienceYears?: number | undefined;
  biography?: string | undefined;
}

export interface UpdateDoctorInput {
  licenseNumber?: string;
  qualification?: string | null;
  specialization?: string | null;
  experienceYears?: number | null;
  biography?: string | null;
}

export interface DoctorListQuery {
  page: number;
  limit: number;
  search?: string | undefined;
  status?: string | undefined;
}