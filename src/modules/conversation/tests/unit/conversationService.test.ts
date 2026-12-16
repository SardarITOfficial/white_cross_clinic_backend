import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const repo = {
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

jest.unstable_mockModule("../../conversationRepository.js", () => repo);

let service: typeof import("../../conversationService.js");

const PATIENT = "patient-1";
const RECEPTIONIST = "staff-recep";
const DOCTOR_ID = "44444444-4444-4444-8444-444444444444";
const CONV_ID = "55555555-5555-4555-8555-555555555555";
const STAFF_UUID = "66666666-6666-4666-8666-666666666666";

const patientUser = {
  id: PATIENT,
  kind: "patient" as const,
  email: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  roles: [] as string[],
  permissions: [] as string[],
};

const staffUser = (role: string, id = RECEPTIONIST) => ({
  ...patientUser,
  id,
  kind: "staff" as const,
  roles: [role],
});

const actor = { staffId: RECEPTIONIST };

const participant = (staffId: string) => ({
  staffId,
  joinedAt: new Date(),
  staff: { id: staffId, firstName: "Sam", lastName: "Staff" },
});

const conversationRecord = (overrides: Record<string, unknown> = {}) => ({
  id: CONV_ID,
  patientId: PATIENT,
  subject: "Question about my results",
  status: "open",
  createdAt: new Date(),
  updatedAt: new Date(),
  patient: {
    id: PATIENT,
    firstName: "Jane",
    lastName: "Doe",
    email: "jane@example.com",
    phone: null,
  },
  participants: [participant(RECEPTIONIST)],
  ...overrides,
});

const messageRecord = (overrides: Record<string, unknown> = {}) => ({
  id: "msg-1",
  conversationId: CONV_ID,
  senderPatientId: PATIENT,
  senderStaffId: null,
  messageType: "text",
  messageContent: "Hello",
  attachmentUrl: null,
  isRead: false,
  createdAt: new Date(),
  senderPatient: { id: PATIENT, firstName: "Jane", lastName: "Doe" },
  senderStaff: null,
  ...overrides,
});

const validStaff = (overrides: Record<string, unknown> = {}) => ({
  id: STAFF_UUID,
  status: "active",
  deletedAt: null,
  staffRoles: [{ role: { name: "doctor" } }],
  ...overrides,
});

beforeAll(async () => {
  service = await import("../../conversationService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("startConversation", () => {
  it("trims input and creates the conversation for the patient", async () => {
    repo.createConversation.mockResolvedValue(conversationRecord({ participants: [] }));

    const result = await service.startConversation(PATIENT, {
      subject: "  Hi  ",
      message: "  Hello  ",
    });

    expect(repo.createConversation).toHaveBeenCalledWith({
      patientId: PATIENT,
      subject: "Hi",
      message: "Hello",
    });
    expect(result.status).toBe("open");
  });
});

describe("listing", () => {
  it("rejects an invalid status filter with 400", async () => {
    await expect(
      service.listMyConversations(PATIENT, { page: 1, limit: 20, status: "nope" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an invalid scope filter with 400", async () => {
    await expect(
      service.listStaffConversations(staffUser("receptionist"), {
        page: 1,
        limit: 20,
        scope: "nope",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("scopes patient lists to the patient across all statuses", async () => {
    repo.listConversations.mockResolvedValue([]);
    repo.countConversations.mockResolvedValue(0);
    repo.countUnreadByConversation.mockResolvedValue([]);

    await service.listMyConversations(PATIENT, { page: 1, limit: 20 });

    expect(repo.listConversations).toHaveBeenCalledWith(
      { patientId: PATIENT },
      0,
      20,
    );
  });

  it("defaults staff lists to open conversations that are assigned or available", async () => {
    repo.listConversations.mockResolvedValue([]);
    repo.countConversations.mockResolvedValue(0);
    repo.countUnreadByConversation.mockResolvedValue([]);

    await service.listStaffConversations(staffUser("receptionist"), {
      page: 1,
      limit: 20,
    });

    const where = repo.listConversations.mock.calls[0]?.[0];
    expect(where).toMatchObject({ status: "open" });
    expect(where).toHaveProperty("OR");
  });

  it("includes unread counts and the last message", async () => {
    repo.listConversations.mockResolvedValue([
      {
        ...conversationRecord(),
        _count: { participants: 1 },
        messages: [messageRecord()],
      },
    ]);
    repo.countConversations.mockResolvedValue(1);
    repo.countUnreadByConversation.mockResolvedValue([
      { conversationId: CONV_ID, _count: { _all: 3 } },
    ]);

    const result = await service.listMyConversations(PATIENT, {
      page: 1,
      limit: 20,
    });

    expect(result.items[0]).toMatchObject({ unreadCount: 3, participantCount: 1 });
    expect(result.items[0]?.lastMessage?.content).toBe("Hello");
    expect(result.pagination.total).toBe(1);
  });
});

describe("getConversation access", () => {
  it("returns 400 for a malformed id", async () => {
    await expect(
      service.getConversation(patientUser, "nope"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 404 when the conversation does not exist", async () => {
    repo.findConversationById.mockResolvedValue(null);

    await expect(
      service.getConversation(patientUser, CONV_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("hides another patient's conversation with 404", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ patientId: "someone-else" }),
    );

    await expect(
      service.getConversation(patientUser, CONV_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("lets the owning patient view it", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());

    const result = await service.getConversation(patientUser, CONV_ID);

    expect(result.id).toBe(CONV_ID);
    expect(result.participants).toHaveLength(1);
  });

  it("lets a receptionist view an unassigned conversation", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );

    const result = await service.getConversation(
      staffUser("receptionist", "staff-new"),
      CONV_ID,
    );

    expect(result.id).toBe(CONV_ID);
  });

  it("hides a conversation assigned to another receptionist", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());

    await expect(
      service.getConversation(staffUser("receptionist", "staff-other"), CONV_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("lets a doctor view only when they are a participant", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [participant(DOCTOR_ID)] }),
    );
    await expect(
      service.getConversation(staffUser("doctor", DOCTOR_ID), CONV_ID),
    ).resolves.toMatchObject({ id: CONV_ID });

    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );
    await expect(
      service.getConversation(staffUser("doctor", DOCTOR_ID), CONV_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("sendMessage", () => {
  it("returns 409 when the conversation is closed", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ status: "closed" }),
    );

    await expect(
      service.sendMessage(patientUser, CONV_ID, "hi"),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createMessage).not.toHaveBeenCalled();
  });

  it("returns 409 when the conversation closes before the insert", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.createMessage.mockResolvedValue(null);

    await expect(
      service.sendMessage(patientUser, CONV_ID, "hi"),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("sends a patient message with the patient as sender", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.createMessage.mockResolvedValue(messageRecord());

    const result = await service.sendMessage(patientUser, CONV_ID, "  hi  ");

    expect(repo.createMessage).toHaveBeenCalledWith({
      conversationId: CONV_ID,
      senderPatientId: PATIENT,
      senderStaffId: null,
      content: "hi",
      joinStaffId: undefined,
    });
    expect(result.senderType).toBe("patient");
  });

  it("sends a participant's reply without joining again", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.createMessage.mockResolvedValue(
      messageRecord({
        senderPatientId: null,
        senderStaffId: RECEPTIONIST,
        senderPatient: null,
        senderStaff: { id: RECEPTIONIST, firstName: "Sam", lastName: "Staff" },
      }),
    );

    const result = await service.sendMessage(
      staffUser("receptionist"),
      CONV_ID,
      "reply",
    );

    expect(repo.createMessage.mock.calls[0]?.[0]).toMatchObject({
      senderStaffId: RECEPTIONIST,
      senderPatientId: null,
      joinStaffId: undefined,
    });
    expect(result.senderType).toBe("staff");
  });

  it("joins an unassigned conversation when a receptionist replies", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );
    repo.createMessage.mockResolvedValue(messageRecord());

    await service.sendMessage(staffUser("receptionist", "staff-new"), CONV_ID, "hi");

    expect(repo.createMessage.mock.calls[0]?.[0]).toMatchObject({
      senderStaffId: "staff-new",
      joinStaffId: "staff-new",
    });
  });
});

describe("markRead", () => {
  it("marks staff messages as read for a patient", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.markMessagesRead.mockResolvedValue({ count: 2 });

    const result = await service.markRead(patientUser, CONV_ID);

    expect(repo.markMessagesRead).toHaveBeenCalledWith(CONV_ID, "patient");
    expect(result).toEqual({ updated: 2 });
  });

  it("returns 403 when staff have not joined", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );

    await expect(
      service.markRead(staffUser("receptionist", "staff-new"), CONV_ID),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.markMessagesRead).not.toHaveBeenCalled();
  });

  it("marks patient messages as read for a participant", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.markMessagesRead.mockResolvedValue({ count: 1 });

    await service.markRead(staffUser("receptionist"), CONV_ID);

    expect(repo.markMessagesRead).toHaveBeenCalledWith(CONV_ID, "staff");
  });
});

describe("addParticipant", () => {
  const add = () =>
    service.addParticipant(staffUser("receptionist"), CONV_ID, STAFF_UUID, actor);

  beforeEach(() => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
  });

  it("returns 400 for a malformed staff id", async () => {
    await expect(
      service.addParticipant(staffUser("receptionist"), CONV_ID, "nope", actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 404 when the staff member does not exist", async () => {
    repo.findStaffForParticipant.mockResolvedValue(null);

    await expect(add()).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 404 for a deleted staff member", async () => {
    repo.findStaffForParticipant.mockResolvedValue(
      validStaff({ deletedAt: new Date() }),
    );

    await expect(add()).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 for an inactive staff member", async () => {
    repo.findStaffForParticipant.mockResolvedValue(
      validStaff({ status: "suspended" }),
    );

    await expect(add()).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when the role is not allowed", async () => {
    repo.findStaffForParticipant.mockResolvedValue(
      validStaff({ staffRoles: [{ role: { name: "lab_technician" } }] }),
    );

    await expect(add()).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.addParticipant).not.toHaveBeenCalled();
  });

  it("returns 409 when already a participant", async () => {
    repo.findStaffForParticipant.mockResolvedValue(validStaff());
    repo.addParticipant.mockRejectedValue({ code: "P2002" });

    await expect(add()).rejects.toMatchObject({ statusCode: 409 });
  });

  it("adds the participant and writes an audit entry", async () => {
    repo.findStaffForParticipant.mockResolvedValue(validStaff());
    repo.addParticipant.mockResolvedValue(participant(STAFF_UUID));

    const result = await add();

    expect(result.staffId).toBe(STAFF_UUID);
    const [conversationId, staffId, audit] =
      repo.addParticipant.mock.calls[0] ?? [];
    expect(conversationId).toBe(CONV_ID);
    expect(staffId).toBe(STAFF_UUID);
    expect(audit).toMatchObject({
      staffId: RECEPTIONIST,
      action: "PARTICIPANT_ADD",
      entityType: "conversation",
      entityId: CONV_ID,
    });
  });
});

describe("removeParticipant", () => {
  const remove = (user = staffUser("receptionist")) =>
    service.removeParticipant(user, CONV_ID, STAFF_UUID, actor);

  it("returns 403 when the caller has not joined", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );

    await expect(remove()).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.removeParticipant).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is not a participant", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.removeParticipant.mockResolvedValue("missing");

    await expect(remove()).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 409 for the last participant of an open conversation", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.removeParticipant.mockResolvedValue("last");

    await expect(remove()).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.removeParticipant.mock.calls[0]?.[2]).toBe(true);
  });

  it("does not protect the last participant of a closed conversation", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ status: "closed" }),
    );
    repo.removeParticipant.mockResolvedValue("removed");

    await remove();

    expect(repo.removeParticipant.mock.calls[0]?.[2]).toBe(false);
  });

  it("removes a participant and audits it", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.removeParticipant.mockResolvedValue("removed");

    const result = await remove();

    expect(result).toEqual({ conversationId: CONV_ID, staffId: STAFF_UUID });
    expect(repo.removeParticipant.mock.calls[0]?.[3]).toMatchObject({
      action: "PARTICIPANT_REMOVE",
      oldValues: { staffId: STAFF_UUID },
    });
  });
});

describe("updateStatus", () => {
  it("returns 403 when the caller has not joined", async () => {
    repo.findConversationById.mockResolvedValue(
      conversationRecord({ participants: [] }),
    );

    await expect(
      service.updateStatus(staffUser("receptionist", "staff-new"), CONV_ID, "closed", actor),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns 409 when the status is unchanged", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());

    await expect(
      service.updateStatus(staffUser("receptionist"), CONV_ID, "open", actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.transitionStatus).not.toHaveBeenCalled();
  });

  it("returns 409 when the status changed concurrently", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.transitionStatus.mockResolvedValue(false);

    await expect(
      service.updateStatus(staffUser("receptionist"), CONV_ID, "closed", actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("closes a conversation and writes an audit entry", async () => {
    repo.findConversationById.mockResolvedValue(conversationRecord());
    repo.transitionStatus.mockResolvedValue(true);

    const result = await service.updateStatus(
      staffUser("receptionist"),
      CONV_ID,
      "closed",
      actor,
    );

    expect(result).toEqual({ id: CONV_ID, status: "closed" });
    const [id, from, to, audit] = repo.transitionStatus.mock.calls[0] ?? [];
    expect(id).toBe(CONV_ID);
    expect(from).toBe("open");
    expect(to).toBe("closed");
    expect(audit).toMatchObject({
      action: "STATUS_CHANGE",
      entityType: "conversation",
      oldValues: { status: "open" },
      newValues: { status: "closed" },
    });
  });
});