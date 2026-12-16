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

const bookingRepo = {
  findBookingById: asyncMock(),
  findBookingHeader: asyncMock(),
  listBookings: asyncMock(),
  countBookings: asyncMock(),
  listBookingItems: asyncMock(),
  findAvailableTests: asyncMock(),
  findAvailablePackages: asyncMock(),
  createBooking: asyncMock(),
  transitionStatus: asyncMock(),
  setBookingNotes: asyncMock(),
  groupByStatus: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../bookingRepository.js", () => bookingRepo);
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
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const patientToken = () => `Bearer ${tokenFor("patient-1", "patient")}`;
const adminToken = () => `Bearer ${tokenFor("staff-admin", "staff")}`;
const receptionistToken = () => `Bearer ${tokenFor("staff-recep", "staff")}`;
const doctorToken = () => `Bearer ${tokenFor("staff-doctor", "staff")}`;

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
  staffRoles: [
    {
      role: {
        name: roleName,
        rolePermissions: [
          { permission: { name: "bookings.read" } },
          { permission: { name: "bookings.manage" } },
        ],
      },
    },
  ],
});

const staffRecords: Record<string, unknown> = {
  "staff-admin": staffRecord("staff-admin", "admin"),
  "staff-recep": staffRecord("staff-recep", "receptionist"),
  "staff-doctor": staffRecord("staff-doctor", "doctor"),
};

const futureDate = (days = 7): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const bookingRecord = (overrides: Record<string, unknown> = {}) => ({
  id: BOOKING_ID,
  bookingNumber: "BK-20261216-ABC123",
  patientId: "patient-1",
  bookingDate: new Date("2026-12-30T00:00:00.000Z"),
  bookingTime: new Date("1970-01-01T09:30:00.000Z"),
  bookingType: "clinic",
  status: "pending",
  notes: null,
  totalAmount: "21.00",
  approvedById: null,
  approvedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  patient: {
    id: "patient-1",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: null,
  },
  items: [
    {
      id: "item-1",
      medicalTestId: TEST_ID,
      packageId: null,
      itemName: "CBC",
      unitPrice: "10.50",
      quantity: 2,
      subtotal: "21.00",
      createdAt: new Date(),
    },
  ],
  ...overrides,
});

const header = (status = "pending", patientId = "patient-1") => ({
  id: BOOKING_ID,
  patientId,
  status,
  notes: null,
});

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(bookingRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue(patientRecord);
  authRepo.findStaffById.mockImplementation(
    async (id) => staffRecords[id as string] ?? null,
  );
  bookingRepo.findAvailableTests.mockResolvedValue([]);
  bookingRepo.findAvailablePackages.mockResolvedValue([]);
});

describe("authentication and role access", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/bookings/my-bookings");

    expect(res.status).toBe(401);
  });

  it("returns 403 when staff create a booking", async () => {
    const res = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", receptionistToken())
      .send({});

    expect(res.status).toBe(403);
  });

  it("returns 403 when staff call my-bookings", async () => {
    const res = await request(app)
      .get("/api/v1/bookings/my-bookings")
      .set("Authorization", adminToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a patient lists all bookings", async () => {
    const res = await request(app)
      .get("/api/v1/bookings")
      .set("Authorization", patientToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a doctor lists all bookings", async () => {
    const res = await request(app)
      .get("/api/v1/bookings")
      .set("Authorization", doctorToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a doctor views a booking", async () => {
    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}`)
      .set("Authorization", doctorToken());

    expect(res.status).toBe(403);
  });
});

describe("POST /api/v1/bookings", () => {
  const post = (body: object) =>
    request(app)
      .post("/api/v1/bookings")
      .set("Authorization", patientToken())
      .send(body);

  const validBody = () => ({
    bookingDate: futureDate(),
    bookingTime: "09:30",
    bookingType: "clinic",
    items: [{ medicalTestId: TEST_ID, quantity: 2 }],
  });

  it("returns 400 when items are missing", async () => {
    const { items: _items, ...rest } = validBody();
    const res = await post(rest);

    expect(res.status).toBe(400);
  });

  it("returns 400 for an empty items array", async () => {
    const res = await post({ ...validBody(), items: [] });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid time", async () => {
    const res = await post({ ...validBody(), bookingTime: "25:00" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid booking type", async () => {
    const res = await post({ ...validBody(), bookingType: "teleport" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when an item has both targets", async () => {
    const res = await post({
      ...validBody(),
      items: [{ medicalTestId: TEST_ID, packageId: PACKAGE_ID }],
    });

    expect(res.status).toBe(400);
  });

  it("returns 400 for a past date", async () => {
    const res = await post({ ...validBody(), bookingDate: "2020-01-01" });

    expect(res.status).toBe(400);
  });

  it("returns 404 when an item is unavailable", async () => {
    const res = await post(validBody());

    expect(res.status).toBe(404);
  });

  it("returns 201 and computes the total on the server", async () => {
    bookingRepo.findAvailableTests.mockResolvedValue([
      { id: TEST_ID, name: "CBC", price: "10.50" },
    ]);
    bookingRepo.createBooking.mockResolvedValue(bookingRecord());

    const res = await post({ ...validBody(), totalAmount: 1 });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.bookingNumber).toBe("BK-20261216-ABC123");
    expect(bookingRepo.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: "patient-1", totalAmount: 21 }),
    );
  });
});

describe("GET /api/v1/bookings/my-bookings", () => {
  it("returns 200 with a paginated list", async () => {
    bookingRepo.listBookings.mockResolvedValue([bookingRecord()]);
    bookingRepo.countBookings.mockResolvedValue(1);

    const res = await request(app)
      .get("/api/v1/bookings/my-bookings")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.pagination.total).toBe(1);
  });

  it("returns 400 for an invalid status filter", async () => {
    const res = await request(app)
      .get("/api/v1/bookings/my-bookings?status=nope")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });
});

describe("GET /api/v1/bookings/:id and /:id/items", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .get("/api/v1/bookings/not-a-uuid")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });

  it("returns 404 for another patient's booking", async () => {
    bookingRepo.findBookingById.mockResolvedValue(
      bookingRecord({ patientId: "someone-else" }),
    );

    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 for the owner", async () => {
    bookingRepo.findBookingById.mockResolvedValue(bookingRecord());

    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
  });

  it("returns 200 for a receptionist viewing any booking", async () => {
    bookingRepo.findBookingById.mockResolvedValue(
      bookingRecord({ patientId: "someone-else" }),
    );

    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}`)
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
  });

  it("returns 200 with items for the owner", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header());
    bookingRepo.listBookingItems.mockResolvedValue(bookingRecord().items);

    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}/items`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({
      itemType: "test",
      itemName: "CBC",
      subtotal: 21,
    });
  });

  it("returns 404 for another patient's items", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(
      header("pending", "someone-else"),
    );

    const res = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}/items`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });
});

describe("POST /api/v1/bookings/:id/cancel", () => {
  const cancel = (token: string) =>
    request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
      .set("Authorization", token);

  it("returns 403 for staff", async () => {
    const res = await cancel(adminToken());

    expect(res.status).toBe(403);
  });

  it("returns 404 for another patient's booking", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(
      header("pending", "someone-else"),
    );

    const res = await cancel(patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 409 for a completed booking", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header("completed"));

    const res = await cancel(patientToken());

    expect(res.status).toBe(409);
  });

  it("returns 200 when cancelled", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header("pending"));
    bookingRepo.transitionStatus.mockResolvedValue(true);

    const res = await cancel(patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: BOOKING_ID, status: "cancelled" });
  });
});

describe("GET /api/v1/bookings (staff list)", () => {
  it("returns 200 for a receptionist", async () => {
    bookingRepo.listBookings.mockResolvedValue([bookingRecord()]);
    bookingRepo.countBookings.mockResolvedValue(1);

    const res = await request(app)
      .get("/api/v1/bookings?status=pending&dateFrom=2026-12-01&dateTo=2026-12-31")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0].patient.email).toBe("jane@example.com");
  });

  it("returns 400 for an invalid date filter", async () => {
    const res = await request(app)
      .get("/api/v1/bookings?dateFrom=31-12-2026")
      .set("Authorization", adminToken());

    expect(res.status).toBe(400);
  });
});

describe("PATCH /api/v1/bookings/:id/status", () => {
  const patch = (token: string, body: object) =>
    request(app)
      .patch(`/api/v1/bookings/${BOOKING_ID}/status`)
      .set("Authorization", token)
      .send(body);

  it("returns 403 for a patient", async () => {
    const res = await patch(patientToken(), { status: "confirmed" });

    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status", async () => {
    const res = await patch(adminToken(), { status: "pending" });

    expect(res.status).toBe(400);
  });

  it("returns 404 when the booking does not exist", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(null);

    const res = await patch(adminToken(), { status: "confirmed" });

    expect(res.status).toBe(404);
  });

  it("returns 409 for a disallowed transition", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header("cancelled"));

    const res = await patch(receptionistToken(), { status: "confirmed" });

    expect(res.status).toBe(409);
  });

  it("returns 200 when a receptionist confirms a pending booking", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header("pending"));
    bookingRepo.transitionStatus.mockResolvedValue(true);

    const res = await patch(receptionistToken(), { status: "confirmed" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: BOOKING_ID, status: "confirmed" });
    expect(bookingRepo.transitionStatus).toHaveBeenCalledWith(
      BOOKING_ID,
      "pending",
      expect.objectContaining({ status: "confirmed", approvedById: "staff-recep" }),
      expect.objectContaining({ action: "STATUS_CHANGE" }),
    );
  });
});

describe("PATCH /api/v1/bookings/:id/notes", () => {
  const patch = (token: string, body: object) =>
    request(app)
      .patch(`/api/v1/bookings/${BOOKING_ID}/notes`)
      .set("Authorization", token)
      .send(body);

  it("returns 403 for a patient", async () => {
    const res = await patch(patientToken(), { notes: "x" });

    expect(res.status).toBe(403);
  });

  it("returns 400 when notes is missing", async () => {
    const res = await patch(adminToken(), {});

    expect(res.status).toBe(400);
  });

  it("returns 400 when notes are too long", async () => {
    const res = await patch(adminToken(), { notes: "a".repeat(1001) });

    expect(res.status).toBe(400);
  });

  it("returns 200 when notes are updated", async () => {
    bookingRepo.findBookingHeader.mockResolvedValue(header());
    bookingRepo.setBookingNotes.mockResolvedValue({
      id: BOOKING_ID,
      notes: "Call patient first",
    });

    const res = await patch(adminToken(), { notes: "Call patient first" });

    expect(res.status).toBe(200);
    expect(res.body.data.notes).toBe("Call patient first");
  });
});

describe("GET /api/v1/bookings/statistics", () => {
  const rows = [
    { status: "pending", _count: { _all: 2 }, _sum: { totalAmount: "10.00" } },
    { status: "confirmed", _count: { _all: 1 }, _sum: { totalAmount: "20.50" } },
  ];

  it("returns 403 for a patient", async () => {
    const res = await request(app)
      .get("/api/v1/bookings/statistics")
      .set("Authorization", patientToken());

    expect(res.status).toBe(403);
  });

  it("is not captured by the :id route", async () => {
    bookingRepo.groupByStatus.mockResolvedValue(rows);

    const res = await request(app)
      .get("/api/v1/bookings/statistics")
      .set("Authorization", adminToken());

    expect(res.status).toBe(200);
    expect(bookingRepo.findBookingById).not.toHaveBeenCalled();
  });

  it("includes totalValue for an admin", async () => {
    bookingRepo.groupByStatus.mockResolvedValue(rows);

    const res = await request(app)
      .get("/api/v1/bookings/statistics")
      .set("Authorization", adminToken());

    expect(res.body.data.total).toBe(3);
    expect(res.body.data.totalValue).toBe(20.5);
  });

  it("omits totalValue for a receptionist", async () => {
    bookingRepo.groupByStatus.mockResolvedValue(rows);

    const res = await request(app)
      .get("/api/v1/bookings/statistics")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(3);
    expect(res.body.data).not.toHaveProperty("totalValue");
  });
});