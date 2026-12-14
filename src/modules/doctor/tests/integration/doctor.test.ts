import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";
import jwt from "jsonwebtoken";
import request from "supertest";

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET = "test-secret";
process.env.LOG_LEVEL = "silent";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const authRepo = {
  findPatientById: asyncMock(),
  findStaffById: asyncMock(),
  staffEmailExists: asyncMock(),
  findRolesByNames: asyncMock(),
};

const repo = {
  findDoctorById: asyncMock(),
  findPublicDoctorById: asyncMock(),
  listDoctors: asyncMock(),
  listPublicDoctors: asyncMock(),
  countDoctors: asyncMock(),
  createDoctor: asyncMock(),
  updateDoctorProfile: asyncMock(),
};

const staffRepo = { setStaffStatus: asyncMock() };

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../doctorRepository.js", () => repo);
jest.unstable_mockModule("../../../staff/staffRepository.js", () => staffRepo);
jest.unstable_mockModule("../../../../lib/prisma.js", () => ({ prisma: {} }));
jest.unstable_mockModule("../../../../shared/utils/mailer.js", () => ({
  sendVerificationEmail: asyncMock(),
  sendPasswordResetEmail: asyncMock(),
}));
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
  AuthTokenType: {
    EMAIL_VERIFICATION: "EMAIL_VERIFICATION",
    PASSWORD_RESET: "PASSWORD_RESET",
  },
}));

let app: import("express").Application;

const ID = "11111111-1111-4111-8111-111111111111";
const BASE = "/api/v1/doctors";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const asStaff = (roleName: string, id = "admin-1") => {
  authRepo.findStaffById.mockResolvedValue({
    id,
    firstName: "Staff",
    lastName: "User",
    email: "staff@example.com",
    status: "active",
    deletedAt: null,
    staffRoles: [{ role: { name: roleName, rolePermissions: [] } }],
  });
  return `Bearer ${tokenFor(id, "staff")}`;
};

const asPatient = () => {
  authRepo.findPatientById.mockResolvedValue({
    id: "patient-1",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    status: "active",
    deletedAt: null,
  });
  return `Bearer ${tokenFor("patient-1", "patient")}`;
};

const doctorRecord = {
  id: ID,
  firstName: "Dana",
  lastName: "Doc",
  email: "dana@example.com",
  phone: null,
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  doctorProfile: {
    licenseNumber: "LIC-1",
    qualification: "MBBS",
    specialization: "Cardiology",
    experienceYears: 10,
    biography: "Bio",
  },
  profile: null,
};

const publicRecord = {
  id: ID,
  firstName: "Dana",
  lastName: "Doc",
  doctorProfile: {
    qualification: "MBBS",
    specialization: "Cardiology",
    experienceYears: 10,
    biography: "Bio",
  },
};

const validDoctor = {
  firstName: "Dana",
  lastName: "Doc",
  email: "dana@example.com",
  password: "Password123",
  licenseNumber: "LIC-1",
  specialization: "Cardiology",
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(staffRepo).forEach((fn) => fn.mockReset());
});

describe("GET /api/v1/doctors", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get(BASE);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a doctor", async () => {
    const res = await request(app)
      .get(BASE)
      .set("Authorization", asStaff("doctor"));
    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status filter from staff", async () => {
    const res = await request(app)
      .get(`${BASE}?status=banana`)
      .set("Authorization", asStaff("receptionist"));
    expect(res.status).toBe(400);
  });

  it("returns only active doctors and public fields to a patient", async () => {
    repo.listPublicDoctors.mockResolvedValue([publicRecord]);
    repo.countDoctors.mockResolvedValue(1);

    const res = await request(app)
      .get(`${BASE}?status=suspended`)
      .set("Authorization", asPatient());

    expect(res.status).toBe(200);
    expect(repo.listPublicDoctors).toHaveBeenCalledWith(
      expect.objectContaining({ status: "active" }),
      0,
      20,
    );
    expect(JSON.stringify(res.body)).not.toContain("email");
    expect(JSON.stringify(res.body)).not.toContain("licenseNumber");
  });

  it("returns full details with pagination to a receptionist", async () => {
    repo.listDoctors.mockResolvedValue([doctorRecord]);
    repo.countDoctors.mockResolvedValue(1);

    const res = await request(app)
      .get(`${BASE}?search=dana`)
      .set("Authorization", asStaff("receptionist"));

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(1);
    expect(res.body.data.items[0].doctorProfile.licenseNumber).toBe("LIC-1");
  });
});

describe("GET /api/v1/doctors/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .get(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 when a patient asks for an unavailable doctor", async () => {
    repo.findPublicDoctorById.mockResolvedValue(null);

    const res = await request(app)
      .get(`${BASE}/${ID}`)
      .set("Authorization", asPatient());

    expect(res.status).toBe(404);
  });

  it("returns 200 with public fields for a patient", async () => {
    repo.findPublicDoctorById.mockResolvedValue(publicRecord);

    const res = await request(app)
      .get(`${BASE}/${ID}`)
      .set("Authorization", asPatient());

    expect(res.status).toBe(200);
    expect(res.body.data.doctorProfile.specialization).toBe("Cardiology");
    expect(JSON.stringify(res.body)).not.toContain("licenseNumber");
  });

  it("returns 200 with full details for an admin", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);

    const res = await request(app)
      .get(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe("dana@example.com");
  });
});

describe("POST /api/v1/doctors", () => {
  it("returns 403 for a patient", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asPatient())
      .send(validDoctor);
    expect(res.status).toBe(403);
  });

  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("receptionist"))
      .send(validDoctor);
    expect(res.status).toBe(403);
  });

  it("returns 400 when the license number is missing", async () => {
    const { licenseNumber: _licenseNumber, ...withoutLicense } = validDoctor;
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(withoutLicense);
    expect(res.status).toBe(400);
  });

  it("returns 400 when staff profile fields are sent without an employee ID", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validDoctor, department: "Cardiology" });
    expect(res.status).toBe(400);
  });

  it("returns 409 when the email already exists", async () => {
    authRepo.staffEmailExists.mockResolvedValue(true);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validDoctor);

    expect(res.status).toBe(409);
  });

  it("returns 409 when the license number is already used", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);
    repo.createDoctor.mockRejectedValue({ code: "P2002" });

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validDoctor);

    expect(res.status).toBe(409);
  });

  it("returns 201 without exposing the password hash", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);
    repo.createDoctor.mockResolvedValue(doctorRecord);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validDoctor);

    expect(res.status).toBe(201);
    expect(res.body.data.doctorProfile.licenseNumber).toBe("LIC-1");
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    expect(repo.createDoctor).toHaveBeenCalledWith(
      expect.objectContaining({ email: "dana@example.com" }),
      expect.objectContaining({ licenseNumber: "LIC-1" }),
      undefined,
      "role-3",
      expect.objectContaining({ action: "CREATE" }),
    );
  });
});

describe("PATCH /api/v1/doctors/:id", () => {
  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("receptionist"))
      .send({ specialization: "Neurology" });
    expect(res.status).toBe(403);
  });

  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown doctor", async () => {
    repo.findDoctorById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ specialization: "Neurology" });

    expect(res.status).toBe(404);
  });

  it("returns 409 when the license number is already used", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    repo.updateDoctorProfile.mockRejectedValue({ code: "P2002" });

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ licenseNumber: "LIC-2" });

    expect(res.status).toBe(409);
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    repo.updateDoctorProfile.mockResolvedValue(doctorRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ specialization: "Neurology", email: "x@y.com", status: "suspended" });

    expect(res.status).toBe(200);
    expect(repo.updateDoctorProfile).toHaveBeenCalledWith(
      ID,
      { specialization: "Neurology" },
      expect.anything(),
    );
  });
});

describe("PATCH /api/v1/doctors/:id/status", () => {
  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("receptionist"))
      .send({ status: "inactive" });
    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "banned" });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown doctor", async () => {
    repo.findDoctorById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "inactive" });

    expect(res.status).toBe(404);
  });

  it("returns 400 when changing your own status", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin", ID))
      .send({ status: "inactive" });

    expect(res.status).toBe(400);
    expect(staffRepo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("returns 200 for another doctor", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    staffRepo.setStaffStatus.mockResolvedValue({ id: ID, status: "inactive" });

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "inactive" });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("inactive");
  });
});