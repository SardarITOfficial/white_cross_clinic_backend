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

const cartRepo = {
  findActiveCart: asyncMock(),
  findActiveCartId: asyncMock(),
  createCart: asyncMock(),
  isTestAvailable: asyncMock(),
  isPackageAvailable: asyncMock(),
  findItemByTarget: asyncMock(),
  findItem: asyncMock(),
  createItem: asyncMock(),
  incrementItemQuantity: asyncMock(),
  setItemQuantity: asyncMock(),
  deleteItem: asyncMock(),
  clearItems: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../cartRepository.js", () => cartRepo);
jest.unstable_mockModule("../../../../shared/utils/mailer.js", () => ({
  sendVerificationEmail: asyncMock(),
  sendPasswordResetEmail: asyncMock(),
}));
jest.unstable_mockModule("../../../../lib/prisma.js", () => ({ prisma: {} }));
jest.unstable_mockModule("../../../../config/database/index.js", () => ({
  db: {},
}));
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
  AuthTokenType: {
    EMAIL_VERIFICATION: "EMAIL_VERIFICATION",
    PASSWORD_RESET: "PASSWORD_RESET",
  },
}));

let app: import("express").Application;

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const PACKAGE_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const CART_ID = "44444444-4444-4444-8444-444444444444";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const patientToken = () => `Bearer ${tokenFor("patient-1", "patient")}`;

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

const adminRecord = {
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
        name: "admin",
        rolePermissions: [{ permission: { name: "staff.manage" } }],
      },
    },
  ],
};

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(cartRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue(patientRecord);
  cartRepo.findActiveCart.mockResolvedValue(null);
});

describe("cart authentication and authorization", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/cart");

    expect(res.status).toBe(401);
  });

  it("returns 403 for a staff token", async () => {
    authRepo.findStaffById.mockResolvedValue(adminRecord);

    const res = await request(app)
      .get("/api/v1/cart")
      .set("Authorization", `Bearer ${tokenFor("staff-1", "staff")}`);

    expect(res.status).toBe(403);
  });
});

describe("GET /api/v1/cart and /summary", () => {
  it("returns 200 with an empty cart", async () => {
    const res = await request(app)
      .get("/api/v1/cart")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.total).toBe(0);
  });

  it("returns 200 with the summary", async () => {
    const res = await request(app)
      .get("/api/v1/cart/summary")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ itemCount: 0, subtotal: 0, total: 0 });
  });
});

describe("POST /api/v1/cart/items", () => {
  const post = (body: object) =>
    request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", patientToken())
      .send(body);

  it("returns 400 when no target is given", async () => {
    const res = await post({ quantity: 1 });

    expect(res.status).toBe(400);
  });

  it("returns 400 when both targets are given", async () => {
    const res = await post({ medicalTestId: TEST_ID, packageId: PACKAGE_ID });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid id", async () => {
    const res = await post({ medicalTestId: "abc" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when the quantity is above the maximum", async () => {
    const res = await post({ medicalTestId: TEST_ID, quantity: 11 });

    expect(res.status).toBe(400);
  });

  it("returns 404 when the test is unavailable", async () => {
    cartRepo.isTestAvailable.mockResolvedValue(false);

    const res = await post({ medicalTestId: TEST_ID });

    expect(res.status).toBe(404);
  });

  it("returns 201 when the item is added", async () => {
    cartRepo.isTestAvailable.mockResolvedValue(true);
    cartRepo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    cartRepo.findItemByTarget.mockResolvedValue(null);
    cartRepo.createItem.mockResolvedValue({ id: ITEM_ID });

    const res = await post({ medicalTestId: TEST_ID, quantity: 2 });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(cartRepo.createItem).toHaveBeenCalledWith(
      CART_ID,
      { medicalTestId: TEST_ID },
      2,
    );
  });
});

describe("PATCH /api/v1/cart/items/:id", () => {
  const patch = (id: string, body: object) =>
    request(app)
      .patch(`/api/v1/cart/items/${id}`)
      .set("Authorization", patientToken())
      .send(body);

  it("returns 400 when the quantity is 0", async () => {
    const res = await patch(ITEM_ID, { quantity: 0 });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid item id", async () => {
    const res = await patch("not-a-uuid", { quantity: 2 });

    expect(res.status).toBe(400);
  });

  it("returns 404 when the item is not in the cart", async () => {
    cartRepo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    cartRepo.findItem.mockResolvedValue(null);

    const res = await patch(ITEM_ID, { quantity: 2 });

    expect(res.status).toBe(404);
  });

  it("returns 200 when the quantity is updated", async () => {
    cartRepo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    cartRepo.findItem.mockResolvedValue({ id: ITEM_ID });
    cartRepo.setItemQuantity.mockResolvedValue({ id: ITEM_ID });

    const res = await patch(ITEM_ID, { quantity: 3 });

    expect(res.status).toBe(200);
    expect(cartRepo.setItemQuantity).toHaveBeenCalledWith(ITEM_ID, 3);
  });
});

describe("DELETE /api/v1/cart/items/:id and /clear", () => {
  it("returns 404 when removing an item that is not in the cart", async () => {
    cartRepo.findActiveCartId.mockResolvedValue(null);

    const res = await request(app)
      .delete(`/api/v1/cart/items/${ITEM_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 when an item is removed", async () => {
    cartRepo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    cartRepo.findItem.mockResolvedValue({ id: ITEM_ID });
    cartRepo.deleteItem.mockResolvedValue({ id: ITEM_ID });

    const res = await request(app)
      .delete(`/api/v1/cart/items/${ITEM_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
  });

  it("returns 200 when the cart is cleared", async () => {
    cartRepo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    cartRepo.clearItems.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .delete("/api/v1/cart/clear")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(cartRepo.clearItems).toHaveBeenCalledWith(CART_ID);
  });
});