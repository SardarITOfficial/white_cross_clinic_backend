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
  listByDoctorAndDate: asyncMock(),
  findAppointmentHeader: asyncMock(),
  transitionStatus: asyncMock(),
};

jest.unstable_mockModule("../../appointmentRepository.js", () => repo);

let service: typeof import("../../appointmentService.js");

const ID = "33333333-3333-4333-8333-333333333333";
const ACTOR = { staffId: "doctor-1" };

const header = (status: string, doctorId = "doctor-1") => ({
  id: ID,
  doctorId,
  status,
});

const record = (status: string) => ({
  id: ID,
  appointmentDate: new Date("2026-12-22T00:00:00.000Z"),
  appointmentTime: new Date("1970-01-01T09:30:00.000Z"),
  type: "in_person",
  reason: null,
  status,
  patient: { id: "patient-1", firstName: "Jane", lastName: "Doe" },
});

beforeAll(async () => {
  service = await import("../../appointmentService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("listDoctorAppointments", () => {
  it("rejects an invalid date with 400", async () => {
    await expect(
      service.listDoctorAppointments("doctor-1", "2026-02-31"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("formats times and leaves cancelled out of the total", async () => {
    repo.listByDoctorAndDate.mockResolvedValue([
      record("waiting"),
      record("consulted"),
      record("cancelled"),
    ]);

    const result = await service.listDoctorAppointments(
      "doctor-1",
      "2026-12-22",
    );

    expect(result.items[0]).toMatchObject({
      time: "09:30",
      date: "2026-12-22",
    });
    expect(result.summary).toEqual({ total: 2, waiting: 1, consulted: 1 });
  });
});

describe("updateStatus", () => {
  it("hides another doctor's appointment with 404", async () => {
    repo.findAppointmentHeader.mockResolvedValue(header("waiting", "doctor-2"));

    await expect(
      service.updateStatus(ID, "in_consultation", ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects a disallowed transition with 409", async () => {
    repo.findAppointmentHeader.mockResolvedValue(header("consulted"));

    await expect(
      service.updateStatus(ID, "in_consultation", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.transitionStatus).not.toHaveBeenCalled();
  });

  it("starts a scheduled appointment", async () => {
    repo.findAppointmentHeader.mockResolvedValue(header("scheduled"));
    repo.transitionStatus.mockResolvedValue(true);

    const result = await service.updateStatus(ID, "in_consultation", ACTOR);

    expect(result).toEqual({ id: ID, status: "in_consultation" });
  });

  it("returns 409 when the status changed concurrently", async () => {
    repo.findAppointmentHeader.mockResolvedValue(header("waiting"));
    repo.transitionStatus.mockResolvedValue(false);

    await expect(
      service.updateStatus(ID, "in_consultation", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("lists all dates when no date is given", async () => {
    repo.listByDoctorAndDate.mockResolvedValue([]);

    await service.listDoctorAppointments("doctor-1", undefined);

    expect(repo.listByDoctorAndDate).toHaveBeenCalledWith(
      "doctor-1",
      undefined,
    );
  });
});
