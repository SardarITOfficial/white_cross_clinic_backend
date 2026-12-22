import { jest, it, expect } from "@jest/globals";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();
const repo = {
  listPatients: asyncMock(),
  findDoctorPatient: asyncMock(),
  saveRecord: asyncMock(),
};

jest.unstable_mockModule("../../doctorPatientRepository.js", () => repo);

it("blocks updates to another doctor's patient", async () => {
  const { updateRecord } = await import("../../doctorPatientService.js");
  repo.findDoctorPatient.mockResolvedValue(null);

  await expect(
    updateRecord("11111111-1111-4111-8111-111111111111", {}, { staffId: "doctor-1" }),
  ).rejects.toMatchObject({ statusCode: 404 });
  expect(repo.saveRecord).not.toHaveBeenCalled();
});