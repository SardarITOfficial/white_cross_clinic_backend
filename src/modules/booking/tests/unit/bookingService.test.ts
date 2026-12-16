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

jest.unstable_mockModule("../../bookingRepository.js", () => repo);

let bookingService: typeof import("../../bookingService.js");

const PATIENT = "patient-1";
const TEST_ID = "11111111-1111-4111-8111-111111111111";
const PACKAGE_ID = "22222222-2222-4222-8222-222222222222";
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const ACTOR = { staffId: "staff-1" };

const patientUser = {
  id: PATIENT,
  kind: "patient" as const,
  email: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  roles: [] as string[],
  permissions: [] as string[],
};

const staffUser = (role: string) => ({
  ...patientUser,
  id: "staff-1",
  kind: "staff" as const,
  roles: [role],
});

const futureDate = (days = 7): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const bookingRecord = (overrides: Record<string, unknown> = {}) => ({
  id: BOOKING_ID,
  bookingNumber: "BK-20261216-ABC123",
  patientId: PATIENT,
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
    id: PATIENT,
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

const baseRequest = () => ({
  bookingDate: futureDate(),
  bookingTime: "09:30",
  bookingType: "clinic" as const,
  items: [{ medicalTestId: TEST_ID, quantity: 2 }],
});

beforeAll(async () => {
  bookingService = await import("../../bookingService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  repo.findAvailableTests.mockResolvedValue([]);
  repo.findAvailablePackages.mockResolvedValue([]);
});

describe("createBooking", () => {
  it("rejects a past date with 400", async () => {
    await expect(
      bookingService.createBooking(PATIENT, {
        ...baseRequest(),
        bookingDate: "2020-01-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createBooking).not.toHaveBeenCalled();
  });

  it("rejects an impossible calendar date with 400", async () => {
    await expect(
      bookingService.createBooking(PATIENT, {
        ...baseRequest(),
        bookingDate: "2099-02-31",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects duplicate items with 400", async () => {
    await expect(
      bookingService.createBooking(PATIENT, {
        ...baseRequest(),
        items: [{ medicalTestId: TEST_ID }, { medicalTestId: TEST_ID }],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an unavailable item with 404", async () => {
    await expect(
      bookingService.createBooking(PATIENT, baseRequest()),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.createBooking).not.toHaveBeenCalled();
  });

  it("snapshots names and prices and computes the total on the server", async () => {
    repo.findAvailableTests.mockResolvedValue([
      { id: TEST_ID, name: "CBC", price: "10.10" },
    ]);
    repo.findAvailablePackages.mockResolvedValue([
      { id: PACKAGE_ID, name: "Basic Package", price: "5.05" },
    ]);
    repo.createBooking.mockResolvedValue(bookingRecord());

    await bookingService.createBooking(PATIENT, {
      ...baseRequest(),
      items: [
        { medicalTestId: TEST_ID, quantity: 2 },
        { packageId: PACKAGE_ID },
      ],
    });

    const data = repo.createBooking.mock.calls[0]?.[0];
    expect(data).toMatchObject({
      patientId: PATIENT,
      bookingType: "clinic",
      bookingTime: new Date("1970-01-01T09:30:00.000Z"),
      totalAmount: 25.25,
      items: [
        {
          medicalTestId: TEST_ID,
          packageId: null,
          itemName: "CBC",
          unitPrice: 10.1,
          quantity: 2,
          subtotal: 20.2,
        },
        {
          medicalTestId: null,
          packageId: PACKAGE_ID,
          itemName: "Basic Package",
          unitPrice: 5.05,
          quantity: 1,
          subtotal: 5.05,
        },
      ],
    });
    expect((data as { bookingNumber: string }).bookingNumber).toMatch(
      /^BK-\d{8}-[0-9A-F]{6}$/,
    );
  });

  it("retries with a new number when the booking number collides", async () => {
    repo.findAvailableTests.mockResolvedValue([
      { id: TEST_ID, name: "CBC", price: "10.50" },
    ]);
    repo.createBooking
      .mockRejectedValueOnce({ code: "P2002" })
      .mockResolvedValueOnce(bookingRecord());

    const result = await bookingService.createBooking(PATIENT, baseRequest());

    expect(repo.createBooking).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ bookingTime: "09:30", totalAmount: 21 });
  });
});

describe("listing and filters", () => {
  it("rejects an invalid status filter with 400", async () => {
    await expect(
      bookingService.listAllBookings({ page: 1, limit: 20, status: "nope" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects dateFrom after dateTo with 400", async () => {
    await expect(
      bookingService.listAllBookings({
        page: 1,
        limit: 20,
        dateFrom: "2026-12-31",
        dateTo: "2026-12-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("scopes my bookings to the patient and paginates", async () => {
    repo.listBookings.mockResolvedValue([bookingRecord()]);
    repo.countBookings.mockResolvedValue(21);

    const result = await bookingService.listMyBookings(PATIENT, {
      page: 2,
      limit: 20,
    });

    expect(repo.listBookings).toHaveBeenCalledWith(
      { patientId: PATIENT },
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
});

describe("getBooking and getBookingItems", () => {
  it("returns 404 for an invalid-but-well-formed id that does not exist", async () => {
    repo.findBookingById.mockResolvedValue(null);

    await expect(
      bookingService.getBooking(patientUser, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 for a malformed id", async () => {
    await expect(
      bookingService.getBooking(patientUser, "nope"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("hides another patient's booking with 404", async () => {
    repo.findBookingById.mockResolvedValue(
      bookingRecord({ patientId: "someone-else" }),
    );

    await expect(
      bookingService.getBooking(patientUser, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("lets staff view any booking", async () => {
    repo.findBookingById.mockResolvedValue(
      bookingRecord({ patientId: "someone-else" }),
    );

    const result = await bookingService.getBooking(
      staffUser("receptionist"),
      BOOKING_ID,
    );

    expect(result.id).toBe(BOOKING_ID);
    expect(result.items).toHaveLength(1);
  });

  it("hides another patient's items with 404", async () => {
    repo.findBookingHeader.mockResolvedValue({
      id: BOOKING_ID,
      patientId: "someone-else",
      status: "pending",
      notes: null,
    });

    await expect(
      bookingService.getBookingItems(patientUser, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.listBookingItems).not.toHaveBeenCalled();
  });
});

describe("cancelOwnBooking", () => {
  const header = (status: string, patientId = PATIENT) => ({
    id: BOOKING_ID,
    patientId,
    status,
    notes: null,
  });

  it("returns 404 for another patient's booking", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending", "someone-else"));

    await expect(
      bookingService.cancelOwnBooking(PATIENT, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 409 when the booking is already completed", async () => {
    repo.findBookingHeader.mockResolvedValue(header("completed"));

    await expect(
      bookingService.cancelOwnBooking(PATIENT, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.transitionStatus).not.toHaveBeenCalled();
  });

  it("cancels a pending booking", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending"));
    repo.transitionStatus.mockResolvedValue(true);

    const result = await bookingService.cancelOwnBooking(PATIENT, BOOKING_ID);

    expect(result).toEqual({ id: BOOKING_ID, status: "cancelled" });
    expect(repo.transitionStatus).toHaveBeenCalledWith(
      BOOKING_ID,
      "pending",
      { status: "cancelled" },
    );
  });

  it("returns 409 when the status changed concurrently", async () => {
    repo.findBookingHeader.mockResolvedValue(header("confirmed"));
    repo.transitionStatus.mockResolvedValue(false);

    await expect(
      bookingService.cancelOwnBooking(PATIENT, BOOKING_ID),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("updateStatus", () => {
  const header = (status: string) => ({
    id: BOOKING_ID,
    patientId: PATIENT,
    status,
    notes: null,
  });

  it("returns 404 when the booking does not exist", async () => {
    repo.findBookingHeader.mockResolvedValue(null);

    await expect(
      bookingService.updateStatus(BOOKING_ID, "confirmed", ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects a disallowed transition with 409", async () => {
    repo.findBookingHeader.mockResolvedValue(header("completed"));

    await expect(
      bookingService.updateStatus(BOOKING_ID, "cancelled", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.transitionStatus).not.toHaveBeenCalled();
  });

  it("rejects skipping straight from pending to completed", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending"));

    await expect(
      bookingService.updateStatus(BOOKING_ID, "completed", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("records the approver when confirming", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending"));
    repo.transitionStatus.mockResolvedValue(true);

    const result = await bookingService.updateStatus(
      BOOKING_ID,
      "confirmed",
      ACTOR,
    );

    expect(result).toEqual({ id: BOOKING_ID, status: "confirmed" });
    const [id, from, data, audit] = repo.transitionStatus.mock.calls[0] ?? [];
    expect(id).toBe(BOOKING_ID);
    expect(from).toBe("pending");
    expect(data).toMatchObject({ status: "confirmed", approvedById: "staff-1" });
    expect((data as { approvedAt: unknown }).approvedAt).toBeInstanceOf(Date);
    expect(audit).toMatchObject({
      staffId: "staff-1",
      action: "STATUS_CHANGE",
      entityType: "booking",
      entityId: BOOKING_ID,
    });
  });

  it("does not set approval fields for other statuses", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending"));
    repo.transitionStatus.mockResolvedValue(true);

    await bookingService.updateStatus(BOOKING_ID, "rejected", ACTOR);

    expect(repo.transitionStatus.mock.calls[0]?.[2]).toEqual({
      status: "rejected",
    });
  });

  it("returns 409 when the booking changed concurrently", async () => {
    repo.findBookingHeader.mockResolvedValue(header("pending"));
    repo.transitionStatus.mockResolvedValue(false);

    await expect(
      bookingService.updateStatus(BOOKING_ID, "confirmed", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("updateNotes", () => {
  it("returns 404 when the booking does not exist", async () => {
    repo.findBookingHeader.mockResolvedValue(null);

    await expect(
      bookingService.updateNotes(BOOKING_ID, "x", ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("stores trimmed notes and writes an audit entry", async () => {
    repo.findBookingHeader.mockResolvedValue({
      id: BOOKING_ID,
      patientId: PATIENT,
      status: "pending",
      notes: "old",
    });
    repo.setBookingNotes.mockResolvedValue({ id: BOOKING_ID, notes: "new" });

    await bookingService.updateNotes(BOOKING_ID, "  new  ", ACTOR);

    const [id, notes, audit] = repo.setBookingNotes.mock.calls[0] ?? [];
    expect(id).toBe(BOOKING_ID);
    expect(notes).toBe("new");
    expect(audit).toMatchObject({
      action: "UPDATE",
      entityType: "booking",
      oldValues: { notes: "old" },
      newValues: { notes: "new" },
    });
  });

  it("stores null when the notes are blank", async () => {
    repo.findBookingHeader.mockResolvedValue({
      id: BOOKING_ID,
      patientId: PATIENT,
      status: "pending",
      notes: "old",
    });
    repo.setBookingNotes.mockResolvedValue({ id: BOOKING_ID, notes: null });

    await bookingService.updateNotes(BOOKING_ID, "   ", ACTOR);

    expect(repo.setBookingNotes.mock.calls[0]?.[1]).toBeNull();
  });
});

describe("getStatistics", () => {
  const rows = [
    { status: "pending", _count: { _all: 2 }, _sum: { totalAmount: "10.00" } },
    { status: "confirmed", _count: { _all: 1 }, _sum: { totalAmount: "20.50" } },
    { status: "completed", _count: { _all: 1 }, _sum: { totalAmount: "11.00" } },
  ];

  it("shows counts and total value to an admin", async () => {
    repo.groupByStatus.mockResolvedValue(rows);

    const stats = await bookingService.getStatistics(staffUser("admin"), {});

    expect(stats).toEqual({
      total: 4,
      byStatus: {
        pending: 2,
        confirmed: 1,
        completed: 1,
        cancelled: 0,
        rejected: 0,
      },
      totalValue: 31.5,
    });
  });

  it("hides the total value from a receptionist", async () => {
    repo.groupByStatus.mockResolvedValue(rows);

    const stats = await bookingService.getStatistics(
      staffUser("receptionist"),
      {},
    );

    expect(stats.total).toBe(4);
    expect(stats).not.toHaveProperty("totalValue");
  });
});