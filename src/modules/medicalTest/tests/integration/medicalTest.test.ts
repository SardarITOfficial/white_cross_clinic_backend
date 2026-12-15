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
  findPublicTestById: asyncMock(),
  findTestById: asyncMock(),
  listPublicTests: asyncMock(),
  countTests: asyncMock(),
  listFeaturedTests: asyncMock(),
  testSlugExists: asyncMock(),
  testCodeExists: asyncMock(),
  createTest: asyncMock(),
  updateTest: asyncMock(),
  setTestActive: asyncMock(),
  softDeleteTest: asyncMock(),
};

const categoryRepo = {
  findCategoryById: asyncMock(),
};

const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  category: { isActive: true, deletedAt: null },
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../medicalTestRepository.js", () => ({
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
const BASE = "/api/v1/medical-tests";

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

const testRecord = {
  id: ID,
  categoryId: CAT_ID,
  name: "CBC",
  slug: "cbc",
  testCode: "CBC01",
  shortDescription: null,
  description: null,
  preparationInstructions: null,
  sampleType: null,
  reportTime: null,
  price: "500.00",
  compareAtPrice: null,
  image: null,
  isActive: true,
  isFeatured: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: CAT_ID, name: "Blood Tests", slug: "blood-tests" },
};

const validTest = {
  categoryId: CAT_ID,
  name: "CBC",
  testCode: "CBC01",
  price: 500,
  compareAtPrice: 600,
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

describe("public medical test endpoints", () => {
  it("GET / returns 200 with pagination and no token", async () => {
    repo.listPublicTests.mockResolvedValue([testRecord]);
    repo.countTests.mockResolvedValue(1);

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
    repo.listFeaturedTests.mockResolvedValue([testRecord]);

    const res = await request(app).get(`${BASE}/featured`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it("GET /alphabetical is not treated as an id", async () => {
    repo.listPublicTests.mockResolvedValue([testRecord]);
    repo.countTests.mockResolvedValue(1);

    const res = await request(app).get(`${BASE}/alphabetical?letter=c`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
  });

  it("GET /alphabetical returns 400 for an invalid letter", async () => {
    const res = await request(app).get(`${BASE}/alphabetical?letter=ab`);
    expect(res.status).toBe(400);
  });

  it("GET /search returns 400 without q", async () => {
    const res = await request(app).get(`${BASE}/search`);
    expect(res.status).toBe(400);
  });

  it("GET /search returns 200 with q", async () => {
    repo.listPublicTests.mockResolvedValue([testRecord]);
    repo.countTests.mockResolvedValue(1);

    const res = await request(app).get(`${BASE}/search?q=cbc`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
  });

  it("GET /:id returns 400 for a malformed id", async () => {
    const res = await request(app).get(`${BASE}/not-a-uuid`);
    expect(res.status).toBe(400);
  });

  it("GET /:id returns 404 for an unknown test", async () => {
    repo.findPublicTestById.mockResolvedValue(null);

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(404);
  });

  it("GET /:id returns 200 with the test details", async () => {
    repo.findPublicTestById.mockResolvedValue(testRecord);

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(200);
    expect(res.body.data.testCode).toBe("CBC01");
  });
});

describe("admin access control", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).post(BASE).send(validTest);
    expect(res.status).toBe(401);
  });

  it("returns 403 for a patient", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asPatient())
      .send(validTest);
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
});

describe("POST /api/v1/medical-tests", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "CBC" });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a negative price", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validTest, price: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 for more than 2 decimal places", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validTest, price: 10.999 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when compare-at price is not above price", async () => {
    usableCategory();

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ ...validTest, compareAtPrice: 500 });

    expect(res.status).toBe(400);
    expect(repo.createTest).not.toHaveBeenCalled();
  });

  it("returns 400 when the category is inactive", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: false,
    });

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validTest);

    expect(res.status).toBe(400);
  });

  it("returns 409 when the test code is already used", async () => {
    usableCategory();
    repo.testCodeExists.mockResolvedValue(true);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validTest);

    expect(res.status).toBe(409);
  });

  it("returns 201 with the created test", async () => {
    usableCategory();
    repo.testCodeExists.mockResolvedValue(false);
    repo.testSlugExists.mockResolvedValue(false);
    repo.createTest.mockResolvedValue(testRecord);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send(validTest);

    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe("cbc");
    expect(repo.createTest).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH /api/v1/medical-tests/:id", () => {
  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown test", async () => {
    repo.findTestById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "New" });

    expect(res.status).toBe(404);
  });

  it("returns 400 when compare-at price is not above the existing price", async () => {
    repo.findTestById.mockResolvedValue(testRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ compareAtPrice: 400 });

    expect(res.status).toBe(400);
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.updateTest.mockResolvedValue(testRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "CBC Full", isActive: false });

    expect(res.status).toBe(200);
    expect(repo.updateTest).toHaveBeenCalledWith(
      ID,
      { name: "CBC Full" },
      expect.anything(),
    );
  });
});

describe("PATCH /api/v1/medical-tests/:id/status", () => {
  it("returns 400 when isActive is missing", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown test", async () => {
    repo.findTestById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(404);
  });

  it("returns 200 when the status changes", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.setTestActive.mockResolvedValue({ id: ID, isActive: false });

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });
});

describe("DELETE /api/v1/medical-tests/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .delete(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown test", async () => {
    repo.findTestById.mockResolvedValue(null);

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(404);
  });

  it("returns 200 when the test is deleted", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.softDeleteTest.mockResolvedValue({ id: ID });

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(repo.softDeleteTest).toHaveBeenCalledTimes(1);
  });
});