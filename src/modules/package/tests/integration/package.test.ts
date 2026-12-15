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
  findPublicPackageById: asyncMock(),
  findPackageById: asyncMock(),
  listPublicPackages: asyncMock(),
  countPackages: asyncMock(),
  listFeaturedPackages: asyncMock(),
  packageSlugExists: asyncMock(),
  packageCodeExists: asyncMock(),
  createPackage: asyncMock(),
  updatePackage: asyncMock(),
  setPackageActive: asyncMock(),
  softDeletePackage: asyncMock(),
  findExistingTestIds: asyncMock(),
  listPackageTestIds: asyncMock(),
  listPublicPackageTests: asyncMock(),
  listAllPackageTests: asyncMock(),
  replacePackageTests: asyncMock(),
};

const categoryRepo = {
  findCategoryById: asyncMock(),
};

const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  OR: [{ categoryId: null }, { category: { isActive: true, deletedAt: null } }],
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../packageRepository.js", () => ({
  ...repo,
  PUBLIC_WHERE,
}));
jest.unstable_mockModule(
  "../../../category/categoryRepository.js",
  () => categoryRepo,
);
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
const CAT_ID = "22222222-2222-4222-8222-222222222222";
const TEST_1 = "44444444-4444-4444-8444-444444444444";
const TEST_2 = "55555555-5555-4555-8555-555555555555";
const BASE = "/api/v1/packages";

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

const packageRecord = {
  id: ID,
  categoryId: CAT_ID,
  name: "Full Body",
  slug: "full-body",
  packageCode: "FB01",
  shortDescription: null,
  description: null,
  preparationInstructions: null,
  price: "1000.00",
  compareAtPrice: null,
  image: null,
  isActive: true,
  isFeatured: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: CAT_ID, name: "Packages", slug: "packages" },
};

const validPackage = {
  categoryId: CAT_ID,
  name: "Full Body",
  packageCode: "FB01",
  price: 1000,
  compareAtPrice: 1200,
};

const usableCategory = () =>
  categoryRepo.findCategoryById.mockResolvedValue({
    id: CAT_ID,
    isActive: true,
  });

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(categoryRepo).forEach((fn) => fn.mockReset());
});

describe("public package endpoints", () => {
  it("GET / returns 200 with pagination and no token", async () => {
    repo.listPublicPackages.mockResolvedValue([packageRecord]);
    repo.countPackages.mockResolvedValue(1);

    const res = await request(app).get(BASE);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.pagination.total).toBe(1);
  });

  it("GET / returns 400 for a malformed categoryId", async () => {
    const res = await request(app).get(`${BASE}?categoryId=nope`);
    expect(res.status).toBe(400);
  });

  it("GET /featured is not treated as an id", async () => {
    repo.listFeaturedPackages.mockResolvedValue([packageRecord]);

    const res = await request(app).get(`${BASE}/featured`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it("GET /search returns 400 without q", async () => {
    const res = await request(app).get(`${BASE}/search`);
    expect(res.status).toBe(400);
  });

  it("GET /search returns 200 with q", async () => {
    repo.listPublicPackages.mockResolvedValue([packageRecord]);
    repo.countPackages.mockResolvedValue(1);

    const res = await request(app).get(`${BASE}/search?q=full`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
  });

  it("GET /:id returns 400 for a malformed id", async () => {
    const res = await request(app).get(`${BASE}/not-a-uuid`);
    expect(res.status).toBe(400);
  });

  it("GET /:id returns 404 for an unknown package", async () => {
    repo.findPublicPackageById.mockResolvedValue(null);

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(404);
  });

  it("GET /:id returns 200 with the package details", async () => {
    repo.findPublicPackageById.mockResolvedValue(packageRecord);

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(200);
    expect(res.body.data.packageCode).toBe("FB01");
  });

  it("GET /:id/tests returns 404 for an unknown package", async () => {
    repo.findPublicPackageById.mockResolvedValue(null);

    const res = await request(app).get(`${BASE}/${ID}/tests`);

    expect(res.status).toBe(404);
  });

  it("GET /:id/tests returns 200 with the tests and no token", async () => {
    repo.findPublicPackageById.mockResolvedValue(packageRecord);
    repo.listPublicPackageTests.mockResolvedValue([{ id: TEST_1 }, { id: TEST_2 }]);

    const res = await request(app).get(`${BASE}/${ID}/tests`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});

describe("admin access control", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).post(BASE).send(validPackage);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a patient", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asPatient())
      .send(validPackage);
    expect(res.status).toBe(403);
  });

  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("receptionist"))
      .send({ name: "X" });
    expect(res.status).toBe(403);
  });

  it("returns 403 for a doctor on delete", async () => {
    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("doctor"));
    expect(res.status).toBe(403);
  });

  it("returns 403 for a doctor on replace tests", async () => {
    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("doctor"))
      .send({ testIds: [TEST_1] });
    expect(res.status).toBe(403);
  });
});

describe("POST /api/v1/packages", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "Full Body" });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a negative price", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validPackage, price: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 for more than 2 decimal places", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validPackage, price: 10.999 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when compare-at price is not above price", async () => {
    usableCategory();

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validPackage, compareAtPrice: 1000 });

    expect(res.status).toBe(400);
    expect(repo.createPackage).not.toHaveBeenCalled();
  });

  it("returns 400 when the category is inactive", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: false,
    });

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validPackage);

    expect(res.status).toBe(400);
  });

  it("returns 409 when the package code is already used", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(true);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validPackage);

    expect(res.status).toBe(409);
  });

  it("returns 201 with the created package", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(false);
    repo.packageSlugExists.mockResolvedValue(false);
    repo.createPackage.mockResolvedValue(packageRecord);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validPackage);

    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe("full-body");
    expect(repo.createPackage).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH /api/v1/packages/:id", () => {
  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "New" });

    expect(res.status).toBe(404);
  });

  it("returns 400 when compare-at price is not above the existing price", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ compareAtPrice: 900 });

    expect(res.status).toBe(400);
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.updatePackage.mockResolvedValue(packageRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "Full Body Plus", isActive: false });

    expect(res.status).toBe(200);
    expect(repo.updatePackage).toHaveBeenCalledWith(
      ID,
      { name: "Full Body Plus" },
      expect.anything(),
    );
  });
});

describe("PATCH /api/v1/packages/:id/status", () => {
  it("returns 400 when isActive is missing", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(404);
  });

  it("returns 200 when the status changes", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.setPackageActive.mockResolvedValue({ id: ID, isActive: false });

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });
});

describe("PUT /api/v1/packages/:id/tests", () => {
  it("returns 400 when testIds is missing", async () => {
    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 for an empty testIds array", async () => {
    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: [] });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a malformed test id", async () => {
    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: ["not-a-uuid"] });
    expect(res.status).toBe(400);
  });

  it("returns 400 for duplicate test ids", async () => {
    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: [TEST_1, TEST_1] });
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: [TEST_1] });

    expect(res.status).toBe(404);
  });

  it("returns 400 when a medical test does not exist", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.findExistingTestIds.mockResolvedValue([]);

    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: [TEST_1] });

    expect(res.status).toBe(400);
    expect(repo.replacePackageTests).not.toHaveBeenCalled();
  });

  it("returns 200 with the new tests", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.findExistingTestIds.mockResolvedValue([TEST_1, TEST_2]);
    repo.listPackageTestIds.mockResolvedValue([]);
    repo.replacePackageTests.mockResolvedValue(undefined);
    repo.listAllPackageTests.mockResolvedValue([{ id: TEST_1 }, { id: TEST_2 }]);

    const res = await request(app)
      .put(`${BASE}/${ID}/tests`)
      .set("Authorization", asStaff("admin"))
      .send({ testIds: [TEST_1, TEST_2] });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(repo.replacePackageTests).toHaveBeenCalledTimes(1);
  });
});

describe("DELETE /api/v1/packages/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .delete(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(404);
  });

  it("returns 200 when the package is deleted", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.softDeletePackage.mockResolvedValue({ id: ID });

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(repo.softDeletePackage).toHaveBeenCalledTimes(1);
  });
});