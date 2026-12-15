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
  listPublicCategories: asyncMock(),
  findPublicCategoryById: asyncMock(),
  listPublicChildren: asyncMock(),
  findCategoryById: asyncMock(),
  categorySlugExists: asyncMock(),
  countCategoryDependents: asyncMock(),
  createCategory: asyncMock(),
  updateCategory: asyncMock(),
  setCategoryActive: asyncMock(),
  setCategorySortOrder: asyncMock(),
  softDeleteCategory: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../categoryRepository.js", () => repo);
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
const PARENT_ID = "22222222-2222-4222-8222-222222222222";
const CHILD_ID = "33333333-3333-4333-8333-333333333333";
const BASE = "/api/v1/categories";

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

const categoryRecord = {
  id: ID,
  parentId: null,
  name: "Blood Tests",
  slug: "blood-tests",
  description: null,
  image: null,
  sortOrder: 0,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("public category endpoints", () => {
  it("GET / returns 200 without a token", async () => {
    repo.listPublicCategories.mockResolvedValue([categoryRecord]);

    const res = await request(app).get(BASE);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
  });

  it("GET /tree is not treated as an id", async () => {
    repo.listPublicCategories.mockResolvedValue([
      { ...categoryRecord, id: PARENT_ID },
      { ...categoryRecord, id: CHILD_ID, parentId: PARENT_ID },
    ]);

    const res = await request(app).get(`${BASE}/tree`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].children).toHaveLength(1);
  });

  it("GET /:id returns 400 for a malformed id", async () => {
    const res = await request(app).get(`${BASE}/not-a-uuid`);
    expect(res.status).toBe(400);
  });

  it("GET /:id returns 404 for an unknown category", async () => {
    repo.findPublicCategoryById.mockResolvedValue(null);

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(404);
  });

  it("GET /:id returns 200 with childrenCount", async () => {
    repo.findPublicCategoryById.mockResolvedValue({
      ...categoryRecord,
      _count: { children: 3 },
    });

    const res = await request(app).get(`${BASE}/${ID}`);

    expect(res.status).toBe(200);
    expect(res.body.data.childrenCount).toBe(3);
  });

  it("GET /:id/children returns 404 for an unknown category", async () => {
    repo.findPublicCategoryById.mockResolvedValue(null);

    const res = await request(app).get(`${BASE}/${ID}/children`);

    expect(res.status).toBe(404);
  });

  it("GET /:id/children returns 200", async () => {
    repo.findPublicCategoryById.mockResolvedValue({
      ...categoryRecord,
      _count: { children: 1 },
    });
    repo.listPublicChildren.mockResolvedValue([
      { ...categoryRecord, id: CHILD_ID, parentId: ID },
    ]);

    const res = await request(app).get(`${BASE}/${ID}/children`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });
});

describe("admin access control", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).post(BASE).send({ name: "X" });
    expect(res.status).toBe(401);
  });

  it("returns 403 for a patient", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asPatient())
      .send({ name: "X" });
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

describe("POST /api/v1/categories", () => {
  it("returns 400 when the name is missing", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid slug", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "X", slug: "Bad Slug!" });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a negative sort order", async () => {
    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "X", sortOrder: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 409 when an explicit slug is already used", async () => {
    repo.categorySlugExists.mockResolvedValue(true);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "X", slug: "taken" });

    expect(res.status).toBe(409);
  });

  it("returns 400 when the parent does not exist", async () => {
    repo.findCategoryById.mockResolvedValue(null);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "Hormones", parentId: PARENT_ID });

    expect(res.status).toBe(400);
  });

  it("returns 201 with a generated slug", async () => {
    repo.categorySlugExists.mockResolvedValue(false);
    repo.createCategory.mockResolvedValue(categoryRecord);

    const res = await request(app)
      .post(BASE)
      .set("Authorization", asStaff("admin"))
      .send({ name: "Blood Tests" });

    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe("blood-tests");
    expect(repo.createCategory).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH /api/v1/categories/:id", () => {
  it("returns 400 for an empty update", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown category", async () => {
    repo.findCategoryById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "New" });

    expect(res.status).toBe(404);
  });

  it("returns 400 when moving a category under its own descendant", async () => {
    const records: Record<string, unknown> = {
      [ID]: categoryRecord,
      [CHILD_ID]: { ...categoryRecord, id: CHILD_ID, parentId: ID },
    };
    repo.findCategoryById.mockImplementation(
      async (id) => records[String(id)] ?? null,
    );

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ parentId: CHILD_ID });

    expect(res.status).toBe(400);
    expect(repo.updateCategory).not.toHaveBeenCalled();
  });

  it("returns 200 and ignores fields that are not editable", async () => {
    repo.findCategoryById.mockResolvedValue(categoryRecord);
    repo.updateCategory.mockResolvedValue(categoryRecord);

    const res = await request(app)
      .patch(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"))
      .send({ name: "Hematology", isActive: false });

    expect(res.status).toBe(200);
    expect(repo.updateCategory).toHaveBeenCalledWith(
      ID,
      { name: "Hematology" },
      expect.anything(),
    );
  });
});

describe("PATCH /api/v1/categories/:id/status", () => {
  it("returns 400 when isActive is missing", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown category", async () => {
    repo.findCategoryById.mockResolvedValue(null);

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(404);
  });

  it("returns 200 when the status changes", async () => {
    repo.findCategoryById.mockResolvedValue(categoryRecord);
    repo.setCategoryActive.mockResolvedValue({ id: ID, isActive: false });

    const res = await request(app)
      .patch(`${BASE}/${ID}/status`)
      .set("Authorization", asStaff("admin"))
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
  });
});

describe("PATCH /api/v1/categories/:id/reorder", () => {
  it("returns 400 for a negative sort order", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/reorder`)
      .set("Authorization", asStaff("admin"))
      .send({ sortOrder: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 400 when sortOrder is missing", async () => {
    const res = await request(app)
      .patch(`${BASE}/${ID}/reorder`)
      .set("Authorization", asStaff("admin"))
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 200 when the order changes", async () => {
    repo.findCategoryById.mockResolvedValue(categoryRecord);
    repo.setCategorySortOrder.mockResolvedValue({ id: ID, sortOrder: 4 });

    const res = await request(app)
      .patch(`${BASE}/${ID}/reorder`)
      .set("Authorization", asStaff("admin"))
      .send({ sortOrder: 4 });

    expect(res.status).toBe(200);
    expect(res.body.data.sortOrder).toBe(4);
  });
});

describe("DELETE /api/v1/categories/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .delete(`${BASE}/not-a-uuid`)
      .set("Authorization", asStaff("admin"));
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown category", async () => {
    repo.findCategoryById.mockResolvedValue(null);

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(404);
  });

  it("returns 409 when the category still has dependents", async () => {
    repo.findCategoryById.mockResolvedValue(categoryRecord);
    repo.countCategoryDependents.mockResolvedValue({
      children: 0,
      tests: 2,
      packages: 0,
    });

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(409);
    expect(repo.softDeleteCategory).not.toHaveBeenCalled();
  });

  it("returns 200 when the category is deleted", async () => {
    repo.findCategoryById.mockResolvedValue(categoryRecord);
    repo.countCategoryDependents.mockResolvedValue({
      children: 0,
      tests: 0,
      packages: 0,
    });
    repo.softDeleteCategory.mockResolvedValue({ id: ID });

    const res = await request(app)
      .delete(`${BASE}/${ID}`)
      .set("Authorization", asStaff("admin"));

    expect(res.status).toBe(200);
    expect(repo.softDeleteCategory).toHaveBeenCalledTimes(1);
  });
});