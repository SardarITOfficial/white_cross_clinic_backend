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

jest.unstable_mockModule("../../notificationRepository.js", () => repo);

let service: typeof import("../../notificationService.js");

const NOTIF_ID = "77777777-7777-4777-8777-777777777777";
const ID_A = "88888888-8888-4888-8888-888888888888";
const ID_B = "99999999-9999-4999-8999-999999999999";
const ACTOR = { staffId: "staff-admin" };

const patientUser = {
  id: "patient-1",
  kind: "patient" as const,
  email: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  roles: [] as string[],
  permissions: [] as string[],
};

const staffUser = {
  ...patientUser,
  id: "staff-1",
  kind: "staff" as const,
  roles: ["receptionist"],
};

const sendRequest = (overrides: Record<string, unknown> = {}) => ({
  recipientType: "patient" as const,
  recipientIds: [ID_A, ID_B],
  type: "announcement",
  title: "  Clinic hours  ",
  message: "  We close early on Friday  ",
  ...overrides,
});

beforeAll(async () => {
  service = await import("../../notificationService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("listMine", () => {
  it("scopes a patient's list to the patient", async () => {
    repo.listNotifications.mockResolvedValue([]);
    repo.countNotifications.mockResolvedValue(0);

    await service.listMine(patientUser, { page: 1, limit: 20 });

    expect(repo.listNotifications).toHaveBeenCalledWith(
      { patientId: "patient-1" },
      0,
      20,
    );
  });

  it("scopes a staff member's list to the staff member with isRead filter", async () => {
    repo.listNotifications.mockResolvedValue([]);
    repo.countNotifications.mockResolvedValue(21);

    const result = await service.listMine(staffUser, {
      page: 2,
      limit: 20,
      isRead: "false",
    });

    expect(repo.listNotifications).toHaveBeenCalledWith(
      { staffId: "staff-1", isRead: false },
      20,
      20,
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 21,
      totalPages: 2,
    });
  });

  it("rejects an invalid isRead filter with 400", async () => {
    await expect(
      service.listMine(patientUser, { page: 1, limit: 20, isRead: "maybe" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("getUnreadCount", () => {
  it("counts unread notifications for the caller", async () => {
    repo.countUnread.mockResolvedValue(4);

    const result = await service.getUnreadCount(patientUser);

    expect(repo.countUnread).toHaveBeenCalledWith({ patientId: "patient-1" });
    expect(result).toEqual({ unreadCount: 4 });
  });
});

describe("markRead", () => {
  it("returns 400 for a malformed id", async () => {
    await expect(
      service.markRead(patientUser, "nope"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 404 when the notification is not owned by the caller", async () => {
    repo.findOwned.mockResolvedValue(null);

    await expect(
      service.markRead(patientUser, NOTIF_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.markOneRead).not.toHaveBeenCalled();
  });

  it("does not update an already read notification", async () => {
    const readAt = new Date("2026-12-01T00:00:00.000Z");
    repo.findOwned.mockResolvedValue({ id: NOTIF_ID, isRead: true, readAt });

    const result = await service.markRead(patientUser, NOTIF_ID);

    expect(result).toEqual({ id: NOTIF_ID, isRead: true, readAt });
    expect(repo.markOneRead).not.toHaveBeenCalled();
  });

  it("marks an unread notification as read", async () => {
    repo.findOwned.mockResolvedValue({ id: NOTIF_ID, isRead: false, readAt: null });
    repo.markOneRead.mockResolvedValue({ count: 1 });

    const result = await service.markRead(staffUser, NOTIF_ID);

    expect(result.isRead).toBe(true);
    expect(result.readAt).toBeInstanceOf(Date);
    expect(repo.markOneRead.mock.calls[0]?.[0]).toBe(NOTIF_ID);
    expect(repo.markOneRead.mock.calls[0]?.[1]).toEqual({ staffId: "staff-1" });
  });
});

describe("markAllRead", () => {
  it("marks all of the caller's notifications and returns the count", async () => {
    repo.markAllRead.mockResolvedValue({ count: 5 });

    const result = await service.markAllRead(patientUser);

    expect(result).toEqual({ updated: 5 });
    expect(repo.markAllRead.mock.calls[0]?.[0]).toEqual({
      patientId: "patient-1",
    });
  });
});

describe("remove", () => {
  it("returns 400 for a malformed id", async () => {
    await expect(service.remove(patientUser, "nope")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns 404 when nothing was deleted", async () => {
    repo.deleteOwned.mockResolvedValue({ count: 0 });

    await expect(
      service.remove(patientUser, NOTIF_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("deletes the caller's notification", async () => {
    repo.deleteOwned.mockResolvedValue({ count: 1 });

    const result = await service.remove(patientUser, NOTIF_ID);

    expect(result).toEqual({ id: NOTIF_ID });
    expect(repo.deleteOwned).toHaveBeenCalledWith(NOTIF_ID, {
      patientId: "patient-1",
    });
  });
});

describe("send", () => {
  it("returns 404 when a recipient is missing or inactive", async () => {
    repo.findActivePatients.mockResolvedValue([{ id: ID_A }]);

    await expect(
      service.send(sendRequest(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.createNotifications).not.toHaveBeenCalled();
  });

  it("creates one row per unique patient recipient and writes an audit entry", async () => {
    repo.findActivePatients.mockResolvedValue([{ id: ID_A }, { id: ID_B }]);
    repo.createNotifications.mockResolvedValue(undefined);

    const result = await service.send(
      sendRequest({ recipientIds: [ID_A, ID_B, ID_A] }),
      ACTOR,
    );

    expect(result).toEqual({ sent: 2 });
    expect(repo.findActivePatients).toHaveBeenCalledWith([ID_A, ID_B]);
    const [rows, audit] = repo.createNotifications.mock.calls[0] ?? [];
    expect(rows).toHaveLength(2);
    expect((rows as unknown[])[0]).toMatchObject({
      patientId: ID_A,
      staffId: null,
      type: "announcement",
      title: "Clinic hours",
      message: "We close early on Friday",
      referenceType: null,
      referenceId: null,
    });
    expect(audit).toMatchObject({
      staffId: "staff-admin",
      action: "NOTIFICATION_SEND",
      entityType: "notification",
      newValues: { recipientType: "patient", recipientCount: 2 },
    });
  });

  it("targets staff when recipientType is staff", async () => {
    repo.findActiveStaff.mockResolvedValue([{ id: ID_A }]);
    repo.createNotifications.mockResolvedValue(undefined);

    await service.send(
      sendRequest({ recipientType: "staff", recipientIds: [ID_A] }),
      ACTOR,
    );

    expect(repo.findActivePatients).not.toHaveBeenCalled();
    const rows = repo.createNotifications.mock.calls[0]?.[0] as unknown[];
    expect(rows[0]).toMatchObject({ patientId: null, staffId: ID_A });
  });
});

describe("getHistory", () => {
  it("rejects an invalid recipientType with 400", async () => {
    await expect(
      service.getHistory({ page: 1, limit: 20, recipientType: "robot" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an invalid isRead with 400", async () => {
    await expect(
      service.getHistory({ page: 1, limit: 20, isRead: "x" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects dateFrom after dateTo with 400", async () => {
    await expect(
      service.getHistory({
        page: 1,
        limit: 20,
        dateFrom: "2026-12-31",
        dateTo: "2026-12-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an impossible date with 400", async () => {
    await expect(
      service.getHistory({ page: 1, limit: 20, dateFrom: "2026-02-31" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("builds filters, includes the whole end day and maps recipients", async () => {
    repo.listHistory.mockResolvedValue([
      {
        id: NOTIF_ID,
        patientId: ID_A,
        staffId: null,
        patient: { id: ID_A, firstName: "Jane", lastName: "Doe", email: "j@x.com" },
        staff: null,
        type: "announcement",
        title: "T",
        message: "M",
        referenceType: null,
        referenceId: null,
        isRead: false,
        readAt: null,
        createdAt: new Date(),
      },
    ]);
    repo.countNotifications.mockResolvedValue(1);

    const result = await service.getHistory({
      page: 1,
      limit: 20,
      recipientType: "patient",
      type: "announcement",
      isRead: "false",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-10",
    });

    expect(repo.listHistory.mock.calls[0]?.[0]).toEqual({
      patientId: { not: null },
      type: "announcement",
      isRead: false,
      createdAt: {
        gte: new Date("2026-12-01T00:00:00.000Z"),
        lt: new Date("2026-12-11T00:00:00.000Z"),
      },
    });
    expect(result.items[0]).toMatchObject({
      recipientType: "patient",
      recipient: { email: "j@x.com" },
    });
  });
});