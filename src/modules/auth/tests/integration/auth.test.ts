import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET = "test-secret";
process.env.LOG_LEVEL = "silent";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const repo = {
  patientEmailExists: asyncMock(),
  staffEmailExists: asyncMock(),
  createPatient: asyncMock(),
  createStaff: asyncMock(),
  findRolesByNames: asyncMock(),
  createAuthToken: asyncMock(),
  consumeAuthToken: asyncMock(),
  markPatientEmailVerified: asyncMock(),
  findPatientCredentials: asyncMock(),
  findStaffCredentials: asyncMock(),
  findPatientById: asyncMock(),
  findStaffById: asyncMock(),
  createRefreshToken: asyncMock(),
  findRefreshToken: asyncMock(),
  revokeRefreshToken: asyncMock(),
  revokeAllRefreshTokens: asyncMock(),
  updatePatientPassword: asyncMock(),
  updateStaffPassword: asyncMock(),
};

jest.unstable_mockModule("../../authRepository.js", () => repo);
jest.unstable_mockModule("../../../../shared/utils/mailer.js", () => ({
  sendVerificationEmail: asyncMock(),
  sendPasswordResetEmail: asyncMock(),
}));
jest.unstable_mockModule("../../../../lib/prisma.js", () => ({ prisma: {} }));
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
  AuthTokenType: {
    EMAIL_VERIFICATION: "EMAIL_VERIFICATION",
    PASSWORD_RESET: "PASSWORD_RESET",
  },
}));

let app: import("express").Application;

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const patientRecord = {
  id: "patient-1",
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: null,
  emailVerifiedAt: new Date(),
  status: "active",
  deletedAt: null,
  createdAt: new Date(),
};

const staffRecord = (roleName: string) => ({
  id: "staff-1",
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  phone: null,
  status: "active",
  deletedAt: null,
  createdAt: new Date(),
  staffRoles: [
    {
      role: {
        name: roleName,
        rolePermissions: [{ permission: { name: "staff.manage" } }],
      },
    },
  ],
});

const validPatient = {
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  password: "Password123",
  confirmPassword: "Password123",
};

const validStaff = {
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  password: "Password123",
  roles: ["receptionist"],
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("POST /api/auth/patient/register", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await request(app)
      .post("/api/auth/patient/register")
      .send({ email: "jane@example.com" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when passwords do not match", async () => {
    const res = await request(app)
      .post("/api/auth/patient/register")
      .send({ ...validPatient, confirmPassword: "Different123" });

    expect(res.status).toBe(400);
  });

  it("returns 409 when the email is already registered", async () => {
    repo.patientEmailExists.mockResolvedValue(true);

    const res = await request(app)
      .post("/api/auth/patient/register")
      .send(validPatient);

    expect(res.status).toBe(409);
    expect(repo.createPatient).not.toHaveBeenCalled();
  });

  it("returns 201 without exposing the password hash", async () => {
    repo.patientEmailExists.mockResolvedValue(false);
    repo.createPatient.mockResolvedValue(patientRecord);
    repo.createAuthToken.mockResolvedValue({});

    const res = await request(app)
      .post("/api/auth/patient/register")
      .send(validPatient);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe("jane@example.com");
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    expect(repo.createAuthToken).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/auth/patient/verify-email", () => {
  it("returns 400 for an invalid or expired token", async () => {
    repo.consumeAuthToken.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/auth/patient/verify-email")
      .send({ token: "bad-token" });

    expect(res.status).toBe(400);
  });

  it("returns 200 and marks the email verified", async () => {
    repo.consumeAuthToken.mockResolvedValue({ patientId: "patient-1" });
    repo.markPatientEmailVerified.mockResolvedValue({ id: "patient-1" });

    const res = await request(app)
      .post("/api/auth/patient/verify-email")
      .send({ token: "good-token" });

    expect(res.status).toBe(200);
    expect(repo.markPatientEmailVerified).toHaveBeenCalledWith("patient-1");
  });
});

describe("POST /api/auth/patient/login", () => {
  const credentials = {
    id: "patient-1",
    passwordHash: bcrypt.hashSync("Password123", 4),
    status: "active",
    deletedAt: null,
    emailVerifiedAt: new Date(),
  };
  const body = { email: "jane@example.com", password: "Password123" };

  it("returns 400 when the password is missing", async () => {
    const res = await request(app)
      .post("/api/auth/patient/login")
      .send({ email: "jane@example.com" });

    expect(res.status).toBe(400);
  });

  it("returns 401 for an unknown email", async () => {
    repo.findPatientCredentials.mockResolvedValue(null);

    const res = await request(app).post("/api/auth/patient/login").send(body);

    expect(res.status).toBe(401);
  });

  it("returns 403 when the email is not verified", async () => {
    repo.findPatientCredentials.mockResolvedValue({
      ...credentials,
      emailVerifiedAt: null,
    });

    const res = await request(app).post("/api/auth/patient/login").send(body);

    expect(res.status).toBe(403);
  });

  it("returns 200 with an access and refresh token", async () => {
    repo.findPatientCredentials.mockResolvedValue(credentials);
    repo.findPatientById.mockResolvedValue(patientRecord);
    repo.createRefreshToken.mockResolvedValue({});

    const res = await request(app).post("/api/auth/patient/login").send(body);

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.refreshToken).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe("jane@example.com");
  });
});

describe("POST /api/auth/patient/refresh", () => {
  it("returns 401 for an unknown refresh token", async () => {
    repo.findRefreshToken.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/auth/patient/refresh")
      .send({ refreshToken: "unknown" });

    expect(res.status).toBe(401);
  });
});

describe("POST /api/auth/patient/forgot-password", () => {
  it("returns 200 even when the email is not registered", async () => {
    repo.findPatientCredentials.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/auth/patient/forgot-password")
      .send({ email: "nobody@example.com" });

    expect(res.status).toBe(200);
    expect(repo.createAuthToken).not.toHaveBeenCalled();
  });
});

describe("GET /api/auth/me", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/auth/me");

    expect(res.status).toBe(401);
  });

  it("returns 401 for an invalid token", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(401);
  });

  it("returns 200 with the patient for a valid token", async () => {
    repo.findPatientById.mockResolvedValue(patientRecord);

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenFor("patient-1", "patient")}`);

    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe("patient");
    expect(res.body.data.email).toBe("jane@example.com");
  });
});

describe("POST /api/auth/staff", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).post("/api/auth/staff").send(validStaff);

    expect(res.status).toBe(401);
  });

  it("returns 403 for a patient token", async () => {
    repo.findPatientById.mockResolvedValue(patientRecord);

    const res = await request(app)
      .post("/api/auth/staff")
      .set("Authorization", `Bearer ${tokenFor("patient-1", "patient")}`)
      .send(validStaff);

    expect(res.status).toBe(403);
  });

  it("returns 403 for a non-admin staff token", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord("receptionist"));

    const res = await request(app)
      .post("/api/auth/staff")
      .set("Authorization", `Bearer ${tokenFor("staff-1", "staff")}`)
      .send(validStaff);

    expect(res.status).toBe(403);
  });

  it("returns 400 when a role does not exist", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord("admin"));
    repo.staffEmailExists.mockResolvedValue(false);
    repo.findRolesByNames.mockResolvedValue([]);

    const res = await request(app)
      .post("/api/auth/staff")
      .set("Authorization", `Bearer ${tokenFor("staff-1", "staff")}`)
      .send(validStaff);

    expect(res.status).toBe(400);
  });

  it("returns 409 when the email already exists", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord("admin"));
    repo.staffEmailExists.mockResolvedValue(true);

    const res = await request(app)
      .post("/api/auth/staff")
      .set("Authorization", `Bearer ${tokenFor("staff-1", "staff")}`)
      .send(validStaff);

    expect(res.status).toBe(409);
  });

  it("returns 201 for an admin token", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord("admin"));
    repo.staffEmailExists.mockResolvedValue(false);
    repo.findRolesByNames.mockResolvedValue([
      { id: "role-1", name: "receptionist" },
    ]);
    repo.createStaff.mockResolvedValue({
      ...staffRecord("receptionist"),
      id: "staff-2",
    });

    const res = await request(app)
      .post("/api/auth/staff")
      .set("Authorization", `Bearer ${tokenFor("staff-1", "staff")}`)
      .send(validStaff);

    expect(res.status).toBe(201);
    expect(res.body.data.roles).toEqual(["receptionist"]);
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
  });
});