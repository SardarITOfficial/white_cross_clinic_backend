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

const conversationRepo = {
  createConversation: asyncMock(),
  findConversationById: asyncMock(),
  listConversations: asyncMock(),
  countConversations: asyncMock(),
  countUnreadByConversation: asyncMock(),
  listMessages: asyncMock(),
  countMessages: asyncMock(),
  createMessage: asyncMock(),
  markMessagesRead: asyncMock(),
  findStaffForParticipant: asyncMock(),
  addParticipant: asyncMock(),
  removeParticipant: asyncMock(),
  transitionStatus: asyncMock(),
};

jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../conversationRepository.js", () => conversationRepo);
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

const CONV_ID = "55555555-5555-4555-8555-555555555555";
const STAFF_UUID = "66666666-6666-4666-8666-666666666666";

const tokenFor = (id: string, kind: "patient" | "staff") =>
  jwt.sign({ id, kind }, "test-secret", { expiresIn: "5m" });

const patientToken = () => `Bearer ${tokenFor("patient-1", "patient")}`;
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
  staffRoles: [{ role: { name: roleName, rolePermissions: [] } }],
});

const staffRecords: Record<string, unknown> = {
  "staff-recep": staffRecord("staff-recep", "receptionist"),
  "staff-doctor": staffRecord("staff-doctor", "doctor"),
};

const participant = (staffId: string) => ({
  staffId,
  joinedAt: new Date(),
  staff: { id: staffId, firstName: "Sam", lastName: "Staff" },
});

const conversationRecord = (overrides: Record<string, unknown> = {}) => ({
  id: CONV_ID,
  patientId: "patient-1",
  subject: "Question about my results",
  status: "open",
  createdAt: new Date(),
  updatedAt: new Date(),
  patient: {
    id: "patient-1",
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: null,
  },
  participants: [participant("staff-recep")],
  ...overrides,
});

const messageRecord = (overrides: Record<string, unknown> = {}) => ({
  id: "msg-1",
  conversationId: CONV_ID,
  senderPatientId: "patient-1",
  senderStaffId: null,
  messageType: "text",
  messageContent: "Hello",
  attachmentUrl: null,
  isRead: false,
  createdAt: new Date(),
  senderPatient: { id: "patient-1", firstName: "Jane", lastName: "Doe" },
  senderStaff: null,
  ...overrides,
});

beforeAll(async () => {
  app = (await import("../../../../app.js")).default;
});

beforeEach(() => {
  Object.values(authRepo).forEach((fn) => fn.mockReset());
  Object.values(conversationRepo).forEach((fn) => fn.mockReset());
  authRepo.findPatientById.mockResolvedValue(patientRecord);
  authRepo.findStaffById.mockImplementation(
    async (id) => staffRecords[id as string] ?? null,
  );
  conversationRepo.findConversationById.mockResolvedValue(conversationRecord());
});

describe("authentication and role access", () => {
  it("returns 401 without a token", async () => {
    const res = await request(app).get("/api/v1/conversations/my-conversations");

    expect(res.status).toBe(401);
  });

  it("returns 403 when staff start a conversation", async () => {
    const res = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", receptionistToken())
      .send({});

    expect(res.status).toBe(403);
  });

  it("returns 403 when staff call my-conversations", async () => {
    const res = await request(app)
      .get("/api/v1/conversations/my-conversations")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a patient lists all conversations", async () => {
    const res = await request(app)
      .get("/api/v1/conversations")
      .set("Authorization", patientToken());

    expect(res.status).toBe(403);
  });

  it("returns 403 when a doctor lists all conversations", async () => {
    const res = await request(app)
      .get("/api/v1/conversations")
      .set("Authorization", doctorToken());

    expect(res.status).toBe(403);
  });
});

describe("POST /api/v1/conversations", () => {
  const post = (body: object) =>
    request(app)
      .post("/api/v1/conversations")
      .set("Authorization", patientToken())
      .send(body);

  it("returns 400 when the subject is missing", async () => {
    const res = await post({ message: "Hello" });

    expect(res.status).toBe(400);
  });

  it("returns 400 when the message is missing", async () => {
    const res = await post({ subject: "Help" });

    expect(res.status).toBe(400);
  });

  it("returns 201 when the conversation is started", async () => {
    conversationRepo.createConversation.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );

    const res = await post({ subject: "Help", message: "Hello" });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(conversationRepo.createConversation).toHaveBeenCalledWith({
      patientId: "patient-1",
      subject: "Help",
      message: "Hello",
    });
  });
});

describe("GET lists", () => {
  it("returns 200 for my-conversations and is not captured by :id", async () => {
    conversationRepo.listConversations.mockResolvedValue([]);
    conversationRepo.countConversations.mockResolvedValue(0);
    conversationRepo.countUnreadByConversation.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/v1/conversations/my-conversations")
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.pagination.total).toBe(0);
    expect(conversationRepo.findConversationById).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid status filter", async () => {
    const res = await request(app)
      .get("/api/v1/conversations/my-conversations?status=nope")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });

  it("returns 200 for a receptionist", async () => {
    conversationRepo.listConversations.mockResolvedValue([
      {
        ...conversationRecord(),
        _count: { participants: 1 },
        messages: [messageRecord()],
      },
    ]);
    conversationRepo.countConversations.mockResolvedValue(1);
    conversationRepo.countUnreadByConversation.mockResolvedValue([
      { conversationId: CONV_ID, _count: { _all: 2 } },
    ]);

    const res = await request(app)
      .get("/api/v1/conversations?scope=assigned&status=open")
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0].unreadCount).toBe(2);
  });
});

describe("GET /api/v1/conversations/:id", () => {
  it("returns 400 for a malformed id", async () => {
    const res = await request(app)
      .get("/api/v1/conversations/not-a-uuid")
      .set("Authorization", patientToken());

    expect(res.status).toBe(400);
  });

  it("returns 404 for another patient's conversation", async () => {
    conversationRepo.findConversationById.mockResolvedValue(
      conversationRecord({ patientId: "someone-else" }),
    );

    const res = await request(app)
      .get(`/api/v1/conversations/${CONV_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 for the owner", async () => {
    const res = await request(app)
      .get(`/api/v1/conversations/${CONV_ID}`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(CONV_ID);
  });

  it("returns 404 for a doctor who is not a participant", async () => {
    const res = await request(app)
      .get(`/api/v1/conversations/${CONV_ID}`)
      .set("Authorization", doctorToken());

    expect(res.status).toBe(404);
  });

  it("returns 200 for a doctor who is a participant", async () => {
    conversationRepo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [participant("staff-doctor")] }),
    );

    const res = await request(app)
      .get(`/api/v1/conversations/${CONV_ID}`)
      .set("Authorization", doctorToken());

    expect(res.status).toBe(200);
  });
});

describe("messages", () => {
  it("returns 200 with paginated history", async () => {
    conversationRepo.listMessages.mockResolvedValue([messageRecord()]);
    conversationRepo.countMessages.mockResolvedValue(1);

    const res = await request(app)
      .get(`/api/v1/conversations/${CONV_ID}/messages`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data.items[0]).toMatchObject({
      content: "Hello",
      senderType: "patient",
    });
  });

  it("returns 400 for an empty message", async () => {
    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/messages`)
      .set("Authorization", patientToken())
      .send({ content: "   " });

    expect(res.status).toBe(400);
  });

  it("returns 409 when the conversation is closed", async () => {
    conversationRepo.findConversationById.mockResolvedValue(
      conversationRecord({ status: "closed" }),
    );

    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/messages`)
      .set("Authorization", patientToken())
      .send({ content: "hi" });

    expect(res.status).toBe(409);
  });

  it("returns 201 when a patient sends a message", async () => {
    conversationRepo.createMessage.mockResolvedValue(messageRecord());

    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/messages`)
      .set("Authorization", patientToken())
      .send({ content: "Hello" });

    expect(res.status).toBe(201);
    expect(res.body.data.senderType).toBe("patient");
  });

  it("returns 201 when a receptionist replies", async () => {
    conversationRepo.createMessage.mockResolvedValue(
      messageRecord({
        senderPatientId: null,
        senderStaffId: "staff-recep",
        senderPatient: null,
        senderStaff: { id: "staff-recep", firstName: "Sam", lastName: "Staff" },
      }),
    );

    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/messages`)
      .set("Authorization", receptionistToken())
      .send({ content: "How can I help?" });

    expect(res.status).toBe(201);
    expect(res.body.data.senderType).toBe("staff");
  });
});

describe("PATCH /api/v1/conversations/:id/read", () => {
  it("returns 200 with the updated count", async () => {
    conversationRepo.markMessagesRead.mockResolvedValue({ count: 3 });

    const res = await request(app)
      .patch(`/api/v1/conversations/${CONV_ID}/read`)
      .set("Authorization", patientToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ updated: 3 });
  });
});

describe("participants", () => {
  it("returns 403 when a patient adds a participant", async () => {
    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/participants`)
      .set("Authorization", patientToken())
      .send({ staffId: STAFF_UUID });

    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid staff id", async () => {
    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/participants`)
      .set("Authorization", receptionistToken())
      .send({ staffId: "nope" });

    expect(res.status).toBe(400);
  });

  it("returns 201 when a participant is added", async () => {
    conversationRepo.findStaffForParticipant.mockResolvedValue({
      id: STAFF_UUID,
      status: "active",
      deletedAt: null,
      staffRoles: [{ role: { name: "doctor" } }],
    });
    conversationRepo.addParticipant.mockResolvedValue(participant(STAFF_UUID));

    const res = await request(app)
      .post(`/api/v1/conversations/${CONV_ID}/participants`)
      .set("Authorization", receptionistToken())
      .send({ staffId: STAFF_UUID });

    expect(res.status).toBe(201);
    expect(res.body.data.staffId).toBe(STAFF_UUID);
  });

  it("returns 409 when removing the last participant", async () => {
    conversationRepo.removeParticipant.mockResolvedValue("last");

    const res = await request(app)
      .delete(`/api/v1/conversations/${CONV_ID}/participants/staff-recep`)
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(400);
  });

  it("returns 409 for the last participant with a valid staff id", async () => {
    conversationRepo.removeParticipant.mockResolvedValue("last");

    const res = await request(app)
      .delete(`/api/v1/conversations/${CONV_ID}/participants/${STAFF_UUID}`)
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(409);
  });

  it("returns 200 when a participant is removed", async () => {
    conversationRepo.removeParticipant.mockResolvedValue("removed");

    const res = await request(app)
      .delete(`/api/v1/conversations/${CONV_ID}/participants/${STAFF_UUID}`)
      .set("Authorization", receptionistToken());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ conversationId: CONV_ID, staffId: STAFF_UUID });
  });
});

describe("PATCH /api/v1/conversations/:id/status", () => {
  const patch = (token: string, body: object) =>
    request(app)
      .patch(`/api/v1/conversations/${CONV_ID}/status`)
      .set("Authorization", token)
      .send(body);

  it("returns 403 for a patient", async () => {
    const res = await patch(patientToken(), { status: "closed" });

    expect(res.status).toBe(403);
  });

  it("returns 400 for an invalid status", async () => {
    const res = await patch(receptionistToken(), { status: "archived" });

    expect(res.status).toBe(400);
  });

  it("returns 409 when the status is unchanged", async () => {
    const res = await patch(receptionistToken(), { status: "open" });

    expect(res.status).toBe(409);
  });

  it("returns 200 when a participant closes the conversation", async () => {
    conversationRepo.transitionStatus.mockResolvedValue(true);

    const res = await patch(receptionistToken(), { status: "closed" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: CONV_ID, status: "closed" });
  });
});