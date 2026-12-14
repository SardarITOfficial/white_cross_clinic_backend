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
};

const repo = {
  findPatientById: asyncMock(),
  listPatients: asyncMock(),
  countPatients: asyncMock(),
  updatePatient: asyncMock(),
  setPatientStatus: asyncMock(),
  listAddresses: asyncMock(),
  countAddresses: asyncMock(),
  findAddress: asyncMock(),
  createAddress: asyncMock(),
  updateAddress: asyncMock(),
  deleteAddress: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../patientRepository.js", () => repo);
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

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const authPatient = {
  id: "patient-1",
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  status: "active",
  deletedAt: null,
};

const authStaff = (roleName: string, permissions: string[]) => ({
  id: "staff-1",
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  status: "active",
  deletedAt: null,
  staffRoles: [
    {
      role: {
        name: roleName,
        rolePermissions: permissions.map((name) => ({ permission: { name } })),
      },
    },
  ],
});

const patientRecord = {
  id: ID,
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: null,
  emailVerifiedAt: new Date(),
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  profile: { dateOfBirth: null, gender: null, profileImage: null },
  addresses: [],
};

const asPatient = () => {
  authRepo.findPatientById.mockResolvedValue(authPatient);
  return `Bearer ${tokenFor("patient-1", "patient")}`;
};

const asStaff = (roleName: string, permissions: string[]) => {
  authRepo.findStaffById.mockResolvedValue(authStaff(roleName, permissions));
  return `Bearer ${tokenFor("staff-1", "staff")}`;
};

const validAddress = {
  addressLine1: "1 High St",
  city: "London",
  postcode: "N1 1AA",
  country: "UK",
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("own profile", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/patients/me");
    expect(res.status).toBe(401);
  });

  it("returns 403 for a staff token", async () => {
    const res = await request(app)
      .get("/api/v1/patients/me")
      .set("Authorization", asStaff("admin", []));
    expect(res.status).toBe(403);
  });

  it("returns 200 for a patient", async () => {
    repo.findPatientById.mockResolvedValue(patientRecord);

    const res = await request(app)
      .get("/api/v1/patients/me")
      .set("Authorization", asPatient());

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe("jane@example.com");
  });

  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch("/api/v1/patients/me")
      .set("Authorization", asPatient())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.updatePatient.mockResolvedValue(patientRecord);

    const res = await request(app)
      .patch("/api/v1/patients/me")
      .set("Authorization", asPatient())
      .send({ firstName: "Janet", status: "suspended", email: "x@y.com" });

    expect(res.status).toBe(200);
    expect(repo.updatePatient).toHaveBeenCalledWith(
      "patient-1",
      { firstName: "Janet" },
      {},
    );
  });
});

describe("own addresses", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await request(app)
      .post("/api/v1/patients/me/addresses")
      .set("Authorization", asPatient())
      .send({ city: "London" });
    expect(res.status).toBe(400);
  });

  it("returns 201 when the address is valid", async () => {
    repo.countAddresses.mockResolvedValue(0);
    repo.createAddress.mockResolvedValue({ id: ID, ...validAddress });

    const res = await request(app)
      .post("/api/v1/patients/me/addresses")
      .set("Authorization", asPatient())
      .send(validAddress);

    expect(res.status).toBe(201);
  });

  it("returns 404 when deleting an address that is not theirs", async () => {
    repo.findAddress.mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/v1/patients/me/addresses/${ID}`)
      .set("Authorization", asPatient());

    expect(res.status).toBe(404);
  });
});

describe("staff patient endpoints", () => {
  it("returns 403 when a patient lists patients", async () => {
    const res = await request(app)
      .get("/api/v1/patients")
      .set("Authorization", asPatient());
    expect(res.status).toBe(403);
  });

  it("returns 403 for a doctor", async () => {
    const res = await request(app)
      .get("/api/v1/patients")
      .set("Authorization", asStaff("doctor", ["patients.read"]));
    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status filter", async () => {
    const res = await request(app)
      .get("/api/v1/patients?status=banana")
      .set("Authorization", asStaff("receptionist", ["patients.read"]));
    expect(res.status).toBe(400);
  });

  it("returns 200 with pagination for a receptionist", async () => {
    repo.listPatients.mockResolvedValue([patientRecord]);
    repo.countPatients.mockResolvedValue(1);

    const res = await request(app)
      .get("/api/v1/patients?search=jane")
      .set("Authorization", asStaff("receptionist", ["patients.read"]));

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(1);
  });

  it("returns 400 for a malformed patient id", async () => {
    const res = await request(app)
      .get("/api/v1/patients/not-a-uuid")
      .set("Authorization", asStaff("admin", ["patients.read"]));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown patient", async () => {
    repo.findPatientById.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/patients/${ID}`)
      .set("Authorization", asStaff("admin", ["patients.read"]));

    expect(res.status).toBe(404);
  });

  it("hides profile details from a receptionist but not an admin", async () => {
    repo.findPatientById.mockResolvedValue(patientRecord);

    const asReceptionist = await request(app)
      .get(`/api/v1/patients/${ID}`)
      .set("Authorization", asStaff("receptionist", ["patients.read"]));
    const asAdmin = await request(app)
      .get(`/api/v1/patients/${ID}`)
      .set("Authorization", asStaff("admin", ["patients.read"]));

    expect(asReceptionist.body.data.profile).toBeUndefined();
    expect(asAdmin.body.data.profile).toBeDefined();
  });

  it("returns 403 when a receptionist edits profile fields", async () => {
    const res = await request(app)
      .patch(`/api/v1/patients/${ID}`)
      .set("Authorization", asStaff("receptionist", ["patients.update"]))
      .send({ gender: "female" });
    expect(res.status).toBe(403);
  });
});

describe("PATCH /api/v1/patients/:id/status", () => {
  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .patch(`/api/v1/patients/${ID}/status`)
      .set("Authorization", asStaff("receptionist", ["patients.update"]))
      .send({ status: "suspended" });
    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status", async () => {
    const res = await request(app)
      .patch(`/api/v1/patients/${ID}/status`)
      .set("Authorization", asStaff("admin", ["patients.status"]))
      .send({ status: "banned" });
    expect(res.status).toBe(400);
  });

  it("returns 200 for an admin", async () => {
    repo.findPatientById.mockResolvedValue(patientRecord);
    repo.setPatientStatus.mockResolvedValue({ id: ID, status: "suspended" });

    const res = await request(app)
      .patch(`/api/v1/patients/${ID}/status`)
      .set("Authorization", asStaff("admin", ["patients.status"]))
      .send({ status: "suspended" });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("suspended");
  });
});