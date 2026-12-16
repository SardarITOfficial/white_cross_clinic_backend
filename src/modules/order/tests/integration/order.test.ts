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

const orderRepo = {
  checkout: asyncMock(),
  findOrderById: asyncMock(),
  listOrders: asyncMock(),
  countOrders: asyncMock(),
  updateStatus: asyncMock(),
  countByStatus: asyncMock(),
  sumPaidTotal: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../orderRepository.js", () => orderRepo);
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

const ORDER_ID = "55555555-5555-4555-8555-555555555555";

const bearer = (id: string, kind: "patient" | "staff") =>
  `Bearer ${jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" })}`;

const patient = () => bearer("patient-1", "patient");
const staff = () => bearer("staff-1", "staff");

const account = {
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: null,
  status: "active",
  deletedAt: null,
  createdAt: new Date(),
};

const staffWithRole = (name: string) => ({
  ...account,
  id: "staff-1",
  staffRoles: [{ role: { name, rolePermissions: [] } }],
});

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(orderRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue({
    ...account,
    id: "patient-1",
    emailVerifiedAt: new Date(),
  });
  orderRepo.listOrders.mockResolvedValue([]);
  orderRepo.countOrders.mockResolvedValue(0);
});

describe("orders authentication and authorization", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/orders/my-orders");
    expect(res.status).toBe(401);
  });

  it("returns 403 when a patient lists all orders", async () => {
    const res = await request(app)
      .get("/api/v1/orders")
      .set("Authorization", patient());
    expect(res.status).toBe(403);
  });

  it("returns 403 when a receptionist reads statistics", async () => {
    authRepo.findStaffById.mockResolvedValue(staffWithRole("receptionist"));
    const res = await request(app)
      .get("/api/v1/orders/statistics")
      .set("Authorization", staff());
    expect(res.status).toBe(403);
  });
});

describe("orders endpoints", () => {
  it("returns 200 with the patient's order history", async () => {
    const res = await request(app)
      .get("/api/v1/orders/my-orders")
      .set("Authorization", patient());
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
  });

  it("returns 400 for checkout without a cart", async () => {
    orderRepo.checkout.mockResolvedValue(null);
    const res = await request(app)
      .post("/api/v1/orders/checkout")
      .set("Authorization", patient())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 for an incomplete billing address", async () => {
    const res = await request(app)
      .post("/api/v1/orders/checkout")
      .set("Authorization", patient())
      .send({ billingAddress: { city: "Dhaka" } });
    expect(res.status).toBe(400);
    expect(orderRepo.checkout).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing order", async () => {
    orderRepo.findOrderById.mockResolvedValue(null);
    const res = await request(app)
      .get(`/api/v1/orders/${ORDER_ID}`)
      .set("Authorization", patient());
    expect(res.status).toBe(404);
  });

  it("returns 400 for an unknown status", async () => {
    authRepo.findStaffById.mockResolvedValue(staffWithRole("admin"));
    const res = await request(app)
      .patch(`/api/v1/orders/${ORDER_ID}/status`)
      .set("Authorization", staff())
      .send({ status: "shipped" });
    expect(res.status).toBe(400);
  });
});
