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
import Stripe from "stripe";

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET = "test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
process.env.STRIPE_CURRENCY = "usd";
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

const paymentRepo = {
  findOrder: asyncMock(),
  findPaymentById: asyncMock(),
  findByIntentId: asyncMock(),
  listPayments: asyncMock(),
  countPayments: asyncMock(),
  findWebhookEvent: asyncMock(),
  saveWebhookEvent: asyncMock(),
  markSucceeded: asyncMock(),
  markNotPaid: asyncMock(),
  markProcessing: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../paymentRepository.js", () => paymentRepo);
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

const patient = () =>
  `Bearer ${jwt.sign({ id: "patient-1", kind: "patient" }, "test-secret")}`;

const payload = JSON.stringify({
  id: "evt_1",
  type: "payment_intent.succeeded",
  data: {
    object: {
      id: "pi_1",
      status: "succeeded",
      client_secret: null,
      amount: 2020,
      currency: "usd",
      latest_charge: "ch_1",
    },
  },
});

const sign = () =>
  new Stripe("sk_test_dummy").webhooks.generateTestHeaderString({
    payload,
    secret: "whsec_test",
  });

const postWebhook = (signature: string) =>
  request(app)
    .post("/api/v1/payments/webhook/stripe")
    .set("Content-Type", "application/json")
    .set("stripe-signature", signature)
    .send(payload);

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(paymentRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue({
    id: "patient-1",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    status: "active",
    deletedAt: null,
    emailVerifiedAt: new Date(),
  });
});

describe("Stripe webhook", () => {
  it("returns 400 for a bad signature", async () => {
    const res = await postWebhook("t=1,v1=bad");
    expect(res.status).toBe(400);
  });

  it("marks the payment succeeded", async () => {
    paymentRepo.findByIntentId.mockResolvedValue({ id: "p-1", orderId: "o-1" });
    const res = await postWebhook(sign());
    expect(res.status).toBe(200);
    expect(paymentRepo.markSucceeded).toHaveBeenCalled();
  });

  it("ignores an event that was already processed", async () => {
    paymentRepo.findWebhookEvent.mockResolvedValue({
      processingStatus: "processed",
    });
    const res = await postWebhook(sign());
    expect(res.status).toBe(200);
    expect(paymentRepo.markSucceeded).not.toHaveBeenCalled();
  });
});

describe("payment access", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/payments");
    expect(res.status).toBe(401);
  });

  it("returns 403 when a patient lists payments", async () => {
    const res = await request(app)
      .get("/api/v1/payments")
      .set("Authorization", patient());
    expect(res.status).toBe(403);
  });

  it("returns 400 for create-intent without orderId", async () => {
    const res = await request(app)
      .post("/api/v1/payments/create-intent")
      .set("Authorization", patient())
      .send({});
    expect(res.status).toBe(400);
  });
});
