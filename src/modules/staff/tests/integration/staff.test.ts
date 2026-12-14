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
  findStaffById: asyncMock(),
  listStaff: asyncMock(),
  countStaff: asyncMock(),
  createStaff: asyncMock(),
  updateStaff: asyncMock(),
  setStaffStatus: asyncMock(),
  replaceStaffRoles: asyncMock(),
  softDeleteStaff: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../staffRepository.js", () => repo);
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
const BASE = "/api/v1/admin/staff";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const authStaff = (roleName: string, id: string) => ({
  id,
  firstName: "Admin",
  lastName: "User",
  email: "admin@example.com",
  status: "active",
  deletedAt: null,
  staffRoles: [{ role: { name: roleName, rolePermissions: [] } }],
});

const asStaff = (roleName: string, id = "admin-1") => {
  authRepo.findStaffById.mockResolvedValue(authStaff(roleName, id));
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

const staffRecord = {
  id: ID,
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  phone: null,
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  staffRoles: [{ role: { id: "role-2", name: "receptionist" } }],
  profile: {
    employeeId: "EMP-1",
    designation: "Front desk",
    department: "Reception",
    profileImage: null,
    joinedAt: null,
  },
  doctorProfile: null,
};

const validStaff = {
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  password: "Password123",
  roles: ["receptionist"],
  employeeId: "EMP-1",
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("access control", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get(BASE);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a patient", async () => {
    const res = await request(app).get(BASE).set("Authorization", asPatient());
    expect(res.status).toBe(403);
  });

  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .get(BASE)
      .set("Authorization", asStaff("receptionist"));
    expect(res.status).toBe(403);
  });

  it("returns 403 for a doctor", async () => {
    const res = await request(app)
      .get(BASE)
      .set("Authorization", asStaff("doctor"));
    expect(res.status).toBe(403);
  });
});

describe("POST /api/v1/admin/staff", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ email: "sam@example.com" });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a weak password", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validStaff, password: "short" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when profile fields are sent without an employee ID", async () => {
    const { employeeId: _employeeId, ...withoutEmployeeId } = validStaff;
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...withoutEmployeeId, department: "Lab" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when the doctor role is requested", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validStaff, roles: ["doctor"] });
    expect(res.status).toBe(400);
    expect(repo.createStaff).not.toHaveBeenCalled();
  });

  it("returns 409 when the email already exists", async () => {
    authRepo.staffEmailExists.mockResolvedValue(true);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validStaff);

    expect(res.status).toBe(409);
  });

  it("returns 400 when a role does not exist", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([]);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validStaff);

    expect(res.status).toBe(400);
  });

  it("returns 201 without exposing the password hash", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([
      { id: "role-2", name: "receptionist" },
    ]);
    repo.createStaff.mockResolvedValue(staffRecord);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validStaff);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.roles).toEqual(["receptionist"]);
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    expect(repo.createStaff).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/v1/admin/staff", () => {
  it("returns 400 for an invalid status filter", async () => {
    const res = await request(app)
      .get(`${BASE}?status=banana`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 200 with pagination and role names", async () => {
    repo.listStaff.mockResolvedValue([staffRecord]);
    repo.countStaff.mockResolvedValue(1);

    const res = await request(app)
      .get(`${BASE}?search=sam&role=receptionist`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(1);
    expect(res.body.data.items[0].roles).toEqual(["receptionist"]);
  });
});

describe("GET /api/v1/admin/staff/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .get(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown staff member", async () => {
    repo.findStaffById.mockResolvedValue(null);

    const res = await request(app)
      .get(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(404);
  });

  it("returns 200 with profile and roles", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    const res = await request(app)
      .get(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe("sam@example.com");
    expect(res.body.data.roles).toEqual(["receptionist"]);
    expect(res.body.data.profile.employeeId).toBe("EMP-1");
  });
});

describe("PATCH /api/v1/admin/staff/:id", () => {
  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 when creating a profile without an employee ID", async () => {
    repo.findStaffById.mockResolvedValue({ ...staffRecord, profile: null });

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ department: "Lab" });

    expect(res.status).toBe(400);
  });

  it("returns 409 when the employee ID is already used", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.updateStaff.mockRejectedValue({ code: "P2002" });

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ employeeId: "EMP-2" });

    expect(res.status).toBe(409);
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.updateStaff.mockResolvedValue(staffRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ firstName: "Samuel", email: "x@y.com", status: "suspended" });

    expect(res.status).toBe(200);
    expect(repo.updateStaff).toHaveBeenCalledWith(
      ID,
      { firstName: "Samuel" },
      {},
      true,
      expect.anything(),
    );
  });
});

describe("PATCH /api/v1/admin/staff/:id/status", () => {
  it("returns 400 for an invalid status", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "banned" });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown staff member", async () => {
    repo.findStaffById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "inactive" });

    expect(res.status).toBe(404);
  });

  it("returns 400 when changing your own status", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin", ID))
      .send({ status: "inactive" });

    expect(res.status).toBe(400);
    expect(repo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("returns 200 for another staff member", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.setStaffStatus.mockResolvedValue({ id: ID, status: "suspended" });

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ status: "suspended" });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("suspended");
  });
});

describe("PATCH /api/v1/admin/staff/:id/roles", () => {
  it("returns 400 for an empty role list", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/roles`)
      .set("Authorization", asStaff("admin"))
      .send({ roles: [] });
    expect(res.status).toBe(400);
  });

  it("returns 400 when removing your own admin role", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}/roles`)
      .set("Authorization", asStaff("admin", ID))
      .send({ roles: ["receptionist"] });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an unknown role", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([]);

    const res = await request(app)
      .patch(`${BASE}/${ID}/roles`)
      .set("Authorization", asStaff("admin"))
      .send({ roles: ["ghost"] });

    expect(res.status).toBe(400);
  });

  it("returns 409 when assigning doctor without a doctor profile", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);

    const res = await request(app)
      .patch(`${BASE}/${ID}/roles`)
      .set("Authorization", asStaff("admin"))
      .send({ roles: ["doctor"] });

    expect(res.status).toBe(409);
  });

  it("returns 200 when the roles are replaced", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-1", name: "admin" }]);
    repo.replaceStaffRoles.mockResolvedValue({
      ...staffRecord,
      staffRoles: [{ role: { id: "role-1", name: "admin" } }],
    });

    const res = await request(app)
      .patch(`${BASE}/${ID}/roles`)
      .set("Authorization", asStaff("admin"))
      .send({ roles: ["admin"] });

    expect(res.status).toBe(200);
    expect(res.body.data.roles).toEqual(["admin"]);
  });
});

describe("DELETE /api/v1/admin/staff/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .delete(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown staff member", async () => {
    repo.findStaffById.mockResolvedValue(null);

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(404);
  });

  it("returns 400 when deleting yourself", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin", ID));

    expect(res.status).toBe(400);
    expect(repo.softDeleteStaff).not.toHaveBeenCalled();
  });

  it("returns 200 when another staff member is removed", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.softDeleteStaff.mockResolvedValue({ id: ID });

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(repo.softDeleteStaff).toHaveBeenCalledTimes(1);
  });
});