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
  findPatientById: asyncMock(),
  updatePatient: asyncMock(),
  setPatientStatus: asyncMock(),
  countAddresses: asyncMock(),
  createAddress: asyncMock(),
  findAddress: asyncMock(),
  updateAddress: asyncMock(),
  deleteAddress: asyncMock(),
};

jest.unstable_mockModule("../../patientRepository.js", () => repo);
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
}));

let patientService: typeof import("../../patientService.js");

const ID = "11111111-1111-4111-8111-111111111111";
const admin = {
  id: "s1",
  kind: "staff" as const,
  email: "a@x.com",
  firstName: "A",
  lastName: "B",
  roles: ["admin"],
  permissions: [],
};
const receptionist = { ...admin, roles: ["receptionist"] };
const patient = {
  id: ID,
  firstName: "Jane",
  lastName: "Doe",
  email: "jane@example.com",
  phone: null,
  emailVerifiedAt: new Date(),
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  profile: { dateOfBirth: null, gender: null, profileImage: null },
  addresses: [],
};
const address = {
  addressLine1: "1 High St",
  city: "London",
  postcode: "N1 1AA",
  country: "UK",
};

beforeAll(async () => {
  patientService = await import("../../patientService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("addAddress", () => {
  it("makes the first address the default", async () => {
    repo.countAddresses.mockResolvedValue(0);
    repo.createAddress.mockResolvedValue({});

    await patientService.addAddress(ID, address);

    expect(repo.createAddress).toHaveBeenCalledWith(ID, address, true);
  });

  it("keeps later addresses non-default unless requested", async () => {
    repo.countAddresses.mockResolvedValue(2);
    repo.createAddress.mockResolvedValue({});

    await patientService.addAddress(ID, address);

    expect(repo.createAddress).toHaveBeenCalledWith(ID, address, false);
  });
});

describe("updateAddress / deleteAddress", () => {
  it("returns 404 when the address belongs to someone else", async () => {
    repo.findAddress.mockResolvedValue(null);

    await expect(
      patientService.updateAddress(ID, ID, { city: "Leeds" }),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(patientService.deleteAddress(ID, ID)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(repo.deleteAddress).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed id", async () => {
    await expect(
      patientService.deleteAddress(ID, "not-a-uuid"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("updatePatient (staff)", () => {
  it("rejects profile fields from a receptionist", async () => {
    await expect(
      patientService.updatePatient(ID, { gender: "female" }, receptionist),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.updatePatient).not.toHaveBeenCalled();
  });

  it("lets a receptionist edit name and phone", async () => {
    repo.findPatientById.mockResolvedValue(patient);
    repo.updatePatient.mockResolvedValue(patient);

    const result = await patientService.updatePatient(
      ID,
      { firstName: "Janet", phone: "123" },
      receptionist,
    );

    expect(repo.updatePatient).toHaveBeenCalledWith(
      ID,
      { firstName: "Janet", phone: "123" },
      {},
    );
    expect(result).not.toHaveProperty("profile");
  });

  it("lets an admin edit profile fields and see the full record", async () => {
    repo.findPatientById.mockResolvedValue(patient);
    repo.updatePatient.mockResolvedValue(patient);

    const result = await patientService.updatePatient(
      ID,
      { gender: "female" },
      admin,
    );

    expect(repo.updatePatient).toHaveBeenCalledWith(ID, {}, { gender: "female" });
    expect(result).toHaveProperty("profile");
  });
});

describe("changeStatus", () => {
  it("returns 404 for an unknown patient", async () => {
    repo.findPatientById.mockResolvedValue(null);

    await expect(
      patientService.changeStatus(ID, "suspended" as never),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("updates the status of an existing patient", async () => {
    repo.findPatientById.mockResolvedValue(patient);
    repo.setPatientStatus.mockResolvedValue({ id: ID, status: "suspended" });

    const result = await patientService.changeStatus(ID, "suspended" as never);

    expect(result).toEqual({ id: ID, status: "suspended" });
  });
});