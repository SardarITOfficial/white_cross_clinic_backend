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

const couponRepo = {
  createCoupon: asyncMock(),
  findCouponById: asyncMock(),
  findCouponByCode: asyncMock(),
  listCoupons: asyncMock(),
  countCoupons: asyncMock(),
  updateCoupon: asyncMock(),
  setActive: asyncMock(),
  deleteCoupon: asyncMock(),
  countUsages: asyncMock(),
  listUsages: asyncMock(),
  countPatientUsages: asyncMock(),
  countPatientUsagesByCoupon: asyncMock(),
  listAvailableCandidates: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../couponRepository.js", () => couponRepo);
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

const COUPON_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const patientToken = () => `Bearer ${tokenFor("patient-1", "patient")}`;
const adminToken = () => `Bearer ${tokenFor("staff-admin", "staff")}`;
const receptionistToken = () => `Bearer ${tokenFor("staff-recep", "staff")}`;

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

const staffRecord = (id: string, roleName: string) => ({
  id,
  firstName: "Sam",
  lastName: "Staff",
  email: `${id}@example.com`,
  phone: null,
  status: "active",
  deletedAt: null,
  createdAt: new Date(),
  staffRoles: [{ role: { name: roleName, rolePermissions: [] } }],
});

const staffRecords: Record<string, unknown> = {
  "staff-admin": staffRecord("staff-admin", "admin"),
  "staff-recep": staffRecord("staff-recep", "receptionist"),
};

const couponRecord = (overrides: Record<string, unknown> = {}) => ({
  id: COUPON_ID,
  code: "WELCOME10",
  description: null,
  discountType: "percentage",
  discountValue: "10.00",
  minimumOrderAmount: null,
  maximumDiscount: null,
  usageLimit: null,
  perPatientLimit: null,
  startsAt: null,
  expiresAt: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  _count: { usages: 0 },
  ...overrides,
});

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(couponRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue(patientRecord);
  authRepo.findStaffById.mockImplementation(
    async (id) => staffRecords[id as string] ?? null,
  );
  couponRepo.countPatientUsages.mockResolvedValue(0);
});

describe("authentication and role access", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/coupons");

    expect(res.status).toBe(401);
  });

  it("returns 403 when a patient lists coupons", async () => {
    const res = await request(app)
      .get("/api/v1/coupons")
      .set("Authorization", patientToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a receptionist lists coupons", async () => {
    const res = await request(app)
      .get("/api/v1/coupons")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when staff call patient endpoints", async () => {
    const validate = await request(app)
      .post("/api/v1/coupons/validate")
      .set("Authorization", adminToken())
      .send({ code: "X", orderAmount: 10 });
    const available = await request(app)
      .get("/api/v1/coupons/available")
      .set("Authorization", adminToken());

    expect(validate.status).toBe(403);
    expect(available.status).toBe(403);
  });
});

describe("POST /api/v1/coupons", () => {
  const post = (body: object, token = adminToken()) =>
    request(app).post("/api/v1/coupons").set("Authorization", token).send(body);

  const validBody = () => ({
    code: "welcome10",
    discountType: "percentage",
    discountValue: 10,
  });

  it("returns 403 for a patient", async () => {
    const res = await post(validBody(), patientToken());

    expect(res.status).toBe(403);
  });

  it("returns 400 when the code is missing", async () => {
    const { code: _code, ...rest } = validBody();
    const res = await post(rest);

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid code", async () => {
    const res = await post({ ...validBody(), code: "no spaces!" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for a non-positive value", async () => {
    const res = await post({ ...validBody(), discountValue: 0 });

    expect(res.status).toBe(400);
  });

  it("returns 400 for a percentage above 100", async () => {
    const res = await post({ ...validBody(), discountValue: 150 });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid discount type", async () => {
    const res = await post({ ...validBody(), discountType: "bogus" });

    expect(res.status).toBe(400);
  });

  it("returns 409 for a duplicate code", async () => {
    couponRepo.createCoupon.mockRejectedValue({ code: "P2002" });

    const res = await post(validBody());

    expect(res.status).toBe(409);
  });

  it("returns 201 and stores the code uppercase", async () => {
    couponRepo.createCoupon.mockResolvedValue(couponRecord());

    const res = await post({ ...validBody(), usageLimit: 100 });

    expect(res.status).toBe(201);
    expect(res.body.data.code).toBe("WELCOME10");
    expect(couponRepo.createCoupon).toHaveBeenCalledWith(
      expect.objectContaining({ code: "WELCOME10", usageLimit: 100, isActive: true }),
      expect.objectContaining({ action: "CREATE", entityType: "coupon" }),
    );
  });
});

describe("GET /api/v1/coupons and /:id", () => {
  it("returns 200 with a paginated list", async () => {
    couponRepo.listCoupons.mockResolvedValue([couponRecord()]);
    couponRepo.countCoupons.mockResolvedValue(1);

    const res = await request(app)
      .get("/api/v1/coupons?status=active&search=wel")
      .set("Authorization", adminToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0].code).toBe("WELCOME10");
  });

  it("returns 400 for an invalid status filter", async () => {
    const res = await request(app)
      .get("/api/v1/coupons?status=nope")
      .set("Authorization", adminToken());

    expect(res.status).toBe(400);
  });

  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .get("/api/v1/coupons/not-a-uuid")
      .set("Authorization", adminToken());

    expect(res.status).toBe(400);
  });

  it("returns 404 when the coupon does not exist", async () => {
    couponRepo.findCouponById.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/coupons/${COUPON_ID}`)
      .set("Authorization", adminToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 for an existing coupon", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());

    const res = await request(app)
      .get(`/api/v1/coupons/${COUPON_ID}`)
      .set("Authorization", adminToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: COUPON_ID, discountValue: 10 });
  });
});

describe("PATCH /api/v1/coupons/:id", () => {
  const patch = (body: object) =>
    request(app)
      .patch(`/api/v1/coupons/${COUPON_ID}`)
      .set("Authorization", adminToken())
      .send(body);

  it("returns 400 for an empty body", async () => {
    const res = await patch({});

    expect(res.status).toBe(400);
  });

  it("returns 409 when changing the value of a used coupon", async () => {
    couponRepo.findCouponById.mockResolvedValue(
      couponRecord({ _count: { usages: 1 } }),
    );

    const res = await patch({ discountValue: 25 });

    expect(res.status).toBe(409);
  });

  it("returns 200 when the update succeeds", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());
    couponRepo.updateCoupon.mockResolvedValue(
      couponRecord({ description: "Welcome offer" }),
    );

    const res = await patch({ description: "Welcome offer" });

    expect(res.status).toBe(200);
    expect(res.body.data.description).toBe("Welcome offer");
  });
});

describe("PATCH /api/v1/coupons/:id/status", () => {
  const patch = (body: object) =>
    request(app)
      .patch(`/api/v1/coupons/${COUPON_ID}/status`)
      .set("Authorization", adminToken())
      .send(body);

  it("returns 400 when isActive is missing", async () => {
    const res = await patch({});

    expect(res.status).toBe(400);
  });

  it("returns 409 when the status is unchanged", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());

    const res = await patch({ isActive: true });

    expect(res.status).toBe(409);
  });

  it("returns 200 when deactivated", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());
    couponRepo.setActive.mockResolvedValue(true);

    const res = await patch({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: COUPON_ID, isActive: false });
  });
});

describe("DELETE /api/v1/coupons/:id", () => {
  const del = () =>
    request(app)
      .delete(`/api/v1/coupons/${COUPON_ID}`)
      .set("Authorization", adminToken());

  it("returns 409 when the coupon has usages", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());
    couponRepo.deleteCoupon.mockResolvedValue("in_use");

    const res = await del();

    expect(res.status).toBe(409);
  });

  it("returns 200 when deleted", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());
    couponRepo.deleteCoupon.mockResolvedValue("deleted");

    const res = await del();

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: COUPON_ID });
  });
});

describe("GET /api/v1/coupons/:id/usages", () => {
  it("returns 404 when the coupon does not exist", async () => {
    couponRepo.findCouponById.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/coupons/${COUPON_ID}/usages`)
      .set("Authorization", adminToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 with usages", async () => {
    couponRepo.findCouponById.mockResolvedValue(couponRecord());
    couponRepo.listUsages.mockResolvedValue([
      {
        id: "usage-1",
        patientId: "patient-1",
        patient: { id: "patient-1", firstName: "Jane", lastName: "Doe", email: "j@x.com" },
        orderId: "order-1",
        order: { id: "order-1", orderNumber: "ORD-20261216-ABC" },
        discountAmount: "12.50",
        usedAt: new Date(),
      },
    ]);
    couponRepo.countUsages.mockResolvedValue(1);

    const res = await request(app)
      .get(`/api/v1/coupons/${COUPON_ID}/usages`)
      .set("Authorization", adminToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0].discountAmount).toBe(12.5);
  });
});

describe("patient endpoints", () => {
  const validate = (body: object) =>
    request(app)
      .post("/api/v1/coupons/validate")
      .set("Authorization", patientToken())
      .send(body);

  it("returns 400 for a missing order amount", async () => {
    const res = await validate({ code: "WELCOME10" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for a non-positive order amount", async () => {
    const res = await validate({ code: "WELCOME10", orderAmount: 0 });

    expect(res.status).toBe(400);
  });

  it("returns 200 with valid false for an unknown code", async () => {
    couponRepo.findCouponByCode.mockResolvedValue(null);

    const res = await validate({ code: "nope", orderAmount: 100 });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ valid: false, reason: "not_found" });
    expect(couponRepo.findCouponByCode).toHaveBeenCalledWith("NOPE");
  });

  it("returns 200 with the discount for a valid code", async () => {
    couponRepo.findCouponByCode.mockResolvedValue(couponRecord());

    const res = await validate({ code: "welcome10", orderAmount: 200 });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      valid: true,
      discountAmount: 20,
      finalAmount: 180,
    });
  });

  it("returns 200 for available and is not captured by :id", async () => {
    couponRepo.listAvailableCandidates.mockResolvedValue([couponRecord()]);
    couponRepo.countPatientUsagesByCoupon.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/v1/coupons/available")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(couponRepo.findCouponById).not.toHaveBeenCalled();
  });
});