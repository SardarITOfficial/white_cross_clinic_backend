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

const notificationRepo = {
  listNotifications: asyncMock(),
  listHistory: asyncMock(),
  countNotifications: asyncMock(),
  countUnread: asyncMock(),
  findOwned: asyncMock(),
  markOneRead: asyncMock(),
  markAllRead: asyncMock(),
  deleteOwned: asyncMock(),
  findActivePatients: asyncMock(),
  findActiveStaff: asyncMock(),
  createNotifications: asyncMock(),
  createNotification: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../notificationRepository.js", () => notificationRepo);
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

const NOTIF_ID = "77777777-7777-4777-8777-777777777777";
const ID_A = "88888888-8888-4888-8888-888888888888";
const REF_ID = "99999999-9999-4999-8999-999999999999";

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

const notificationRow = () => ({
  id: NOTIF_ID,
  type: "announcement",
  title: "Clinic hours",
  message: "We close early on Friday",
  referenceType: null,
  referenceId: null,
  isRead: false,
  readAt: null,
  createdAt: new Date(),
});

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(notificationRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue(patientRecord);
  authRepo.findStaffById.mockImplementation(
    async (id) => staffRecords[id as string] ?? null,
  );
});

describe("authentication", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/notifications");

    expect(res.status).toBe(401);
  });
});

describe("GET /api/v1/notifications", () => {
  it("returns 200 with a paginated list for a patient", async () => {
    notificationRepo.listNotifications.mockResolvedValue([notificationRow()]);
    notificationRepo.countNotifications.mockResolvedValue(1);

    const res = await request(app)
      .get("/api/v1/notifications?isRead=false")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(notificationRepo.listNotifications.mock.calls[0]?.[0]).toEqual({
      patientId: "patient-1",
      isRead: false,
    });
  });

  it("returns 200 for a staff member", async () => {
    notificationRepo.listNotifications.mockResolvedValue([]);
    notificationRepo.countNotifications.mockResolvedValue(0);

    const res = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(notificationRepo.listNotifications.mock.calls[0]?.[0]).toEqual({
      staffId: "staff-recep",
    });
  });

  it("returns 400 for an invalid isRead filter", async () => {
    const res = await request(app)
      .get("/api/v1/notifications?isRead=maybe")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });
});

describe("GET /api/v1/notifications/unread-count", () => {
  it("returns the unread count and is not captured by :id", async () => {
    notificationRepo.countUnread.mockResolvedValue(3);

    const res = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ unreadCount: 3 });
  });
});

describe("PATCH /api/v1/notifications/read-all", () => {
  it("marks all as read and is not captured by :id/read", async () => {
    notificationRepo.markAllRead.mockResolvedValue({ count: 4 });

    const res = await request(app)
      .patch("/api/v1/notifications/read-all")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ updated: 4 });
    expect(notificationRepo.findOwned).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/v1/notifications/:id/read", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .patch("/api/v1/notifications/not-a-uuid/read")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });

  it("returns 404 for another user's notification", async () => {
    notificationRepo.findOwned.mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/v1/notifications/${NOTIF_ID}/read`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 when marked as read", async () => {
    notificationRepo.findOwned.mockResolvedValue({
      id: NOTIF_ID,
      isRead: false,
      readAt: null,
    });
    notificationRepo.markOneRead.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .patch(`/api/v1/notifications/${NOTIF_ID}/read`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: NOTIF_ID, isRead: true });
  });
});

describe("DELETE /api/v1/notifications/:id", () => {
  it("returns 404 when nothing was deleted", async () => {
    notificationRepo.deleteOwned.mockResolvedValue({ count: 0 });

    const res = await request(app)
      .delete(`/api/v1/notifications/${NOTIF_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 when deleted", async () => {
    notificationRepo.deleteOwned.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .delete(`/api/v1/notifications/${NOTIF_ID}`)
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: NOTIF_ID });
    expect(notificationRepo.deleteOwned).toHaveBeenCalledWith(NOTIF_ID, {
      staffId: "staff-recep",
    });
  });
});

describe("POST /api/v1/notifications/admin/send", () => {
  const post = (token: string, body: object) =>
    request(app)
      .post("/api/v1/notifications/admin/send")
      .set("Authorization", token)
      .send(body);

  const validBody = () => ({
    recipientType: "patient",
    recipientIds: [ID_A],
    type: "announcement",
    title: "Clinic hours",
    message: "We close early on Friday",
  });

  it("returns 403 for a patient", async () => {
    const res = await post(patientToken(), validBody());

    expect(res.status).toBe(403);
  });

  it("returns 403 for a receptionist", async () => {
    const res = await post(receptionistToken(), validBody());

    expect(res.status).toBe(403);
  });

  it("returns 400 for an empty recipients list", async () => {
    const res = await post(adminToken(), { ...validBody(), recipientIds: [] });

    expect(res.status).toBe(400);
  });

  it("returns 400 for a non-uuid recipient", async () => {
    const res = await post(adminToken(), {
      ...validBody(),
      recipientIds: ["nope"],
    });

    expect(res.status).toBe(400);
  });

  it("returns 400 for an invalid type", async () => {
    const res = await post(adminToken(), { ...validBody(), type: "Bad Type" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when referenceId is sent without referenceType", async () => {
    const res = await post(adminToken(), { ...validBody(), referenceId: REF_ID });

    expect(res.status).toBe(400);
  });

  it("returns 404 when a recipient is unavailable", async () => {
    notificationRepo.findActivePatients.mockResolvedValue([]);

    const res = await post(adminToken(), validBody());

    expect(res.status).toBe(404);
  });

  it("returns 201 when notifications are sent", async () => {
    notificationRepo.findActivePatients.mockResolvedValue([{ id: ID_A }]);
    notificationRepo.createNotifications.mockResolvedValue(undefined);

    const res = await post(adminToken(), {
      ...validBody(),
      referenceType: "booking",
      referenceId: REF_ID,
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ sent: 1 });
    expect(notificationRepo.createNotifications).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          patientId: ID_A,
          referenceType: "booking",
          referenceId: REF_ID,
        }),
      ],
      expect.objectContaining({ action: "NOTIFICATION_SEND" }),
    );
  });
});

describe("GET /api/v1/notifications/admin/history", () => {
  it("returns 403 for a receptionist", async () => {
    const res = await request(app)
      .get("/api/v1/notifications/admin/history")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid filter", async () => {
    const res = await request(app)
      .get("/api/v1/notifications/admin/history?recipientType=robot")
      .set("Authorization", adminToken());

    expect(res.status).toBe(400);
  });

  it("returns 200 for an admin", async () => {
    notificationRepo.listHistory.mockResolvedValue([
      {
        ...notificationRow(),
        patientId: ID_A,
        staffId: null,
        patient: { id: ID_A, firstName: "Jane", lastName: "Doe", email: "j@x.com" },
        staff: null,
      },
    ]);
    notificationRepo.countNotifications.mockResolvedValue(1);

    const res = await request(app)
      .get(
        "/api/v1/notifications/admin/history?recipientType=patient&dateFrom=2026-12-01&dateTo=2026-12-31",
      )
      .set("Authorization", adminToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0]).toMatchObject({
      recipientType: "patient",
      recipient: { email: "j@x.com" },
    });
  });
});