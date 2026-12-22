import { jest, it, expect } from "@jest/globals";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();
const repo = { listByDoctor: asyncMock(), replaceForDoctor: asyncMock() };

jest.unstable_mockModule("../../scheduleRepository.js", () => repo);

it("saves slots for the logged-in doctor and maps _id to id", async () => {
  const { saveSchedule } = await import("../../scheduleService.js");
  repo.listByDoctor.mockResolvedValue([]);

  await saveSchedule("doctor-1", [
    { _id: "slot-1", day: "Monday", shift: "morning", from: "09:00", to: "12:00" },
  ]);

  expect(repo.replaceForDoctor).toHaveBeenCalledWith("doctor-1", [
    { id: "slot-1", day: "Monday", shift: "morning", from: "09:00", to: "12:00" },
  ]);
});