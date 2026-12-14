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
  findDoctorById: asyncMock(),
  findPublicDoctorById: asyncMock(),
  listDoctors: asyncMock(),
  listPublicDoctors: asyncMock(),
  countDoctors: asyncMock(),
  createDoctor: asyncMock(),
  updateDoctorProfile: asyncMock(),
};

const staffRepo = { setStaffStatus: asyncMock() };

const authRepo = {
  staffEmailExists: asyncMock(),
  findRolesByNames: asyncMock(),
};

jest.unstable_mockModule("../../doctorRepository.js", () => repo);
jest.unstable_mockModule("../../../staff/staffRepository.js", () => staffRepo);
jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
}));

let doctorService: typeof import("../../doctorService.js");

const ID = "11111111-1111-4111-8111-111111111111";
const actor = { staffId: "admin-1" };

const patientUser = {
  id: "patient-1",
  kind: "patient" as const,
  email: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  roles: [],
  permissions: [],
};
const staffUser = {
  ...patientUser,
  id: "admin-1",
  kind: "staff" as const,
  roles: ["receptionist"],
};

const doctorRecord = {
  id: ID,
  firstName: "Dana",
  lastName: "Doc",
  email: "dana@example.com",
  phone: null,
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  doctorProfile: {
    licenseNumber: "LIC-1",
    qualification: "MBBS",
    specialization: "Cardiology",
    experienceYears: 10,
    biography: "Bio",
  },
  profile: null,
};

const newDoctor = {
  firstName: "Dana",
  lastName: "Doc",
  email: "dana@example.com",
  password: "Password123",
  licenseNumber: "LIC-1",
  specialization: "Cardiology",
};

beforeAll(async () => {
  doctorService = await import("../../doctorService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(staffRepo).forEach((fn) => fn.mockReset());
  Object.values(authRepo).forEach((fn) => fn.mockReset());
});

describe("listDoctors", () => {
  it("forces active status and the public view for a patient", async () => {
    repo.listPublicDoctors.mockResolvedValue([]);
    repo.countDoctors.mockResolvedValue(0);

    await doctorService.listDoctors(
      { page: 1, limit: 20, status: "suspended" },
      patientUser,
    );

    expect(repo.listPublicDoctors).toHaveBeenCalledWith(
      expect.objectContaining({ status: "active" }),
      0,
      20,
    );
    expect(repo.listDoctors).not.toHaveBeenCalled();
  });

  it("applies the status filter for staff", async () => {
    repo.listDoctors.mockResolvedValue([doctorRecord]);
    repo.countDoctors.mockResolvedValue(1);

    const result = await doctorService.listDoctors(
      { page: 2, limit: 10, status: "suspended" },
      staffUser,
    );

    expect(repo.listDoctors).toHaveBeenCalledWith(
      expect.objectContaining({ status: "suspended" }),
      10,
      10,
    );
    expect(result.pagination.total).toBe(1);
  });

  it("rejects an invalid status filter for staff", async () => {
    await expect(
      doctorService.listDoctors({ page: 1, limit: 20, status: "banana" }, staffUser),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("getDoctor", () => {
  it("returns 404 when a patient asks for an unavailable doctor", async () => {
    repo.findPublicDoctorById.mockResolvedValue(null);

    await expect(
      doctorService.getDoctor(ID, patientUser),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 for a malformed id", async () => {
    await expect(
      doctorService.getDoctor("not-a-uuid", staffUser),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns the full record for staff", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);

    const result = await doctorService.getDoctor(ID, staffUser);

    expect(result).toHaveProperty("email");
    expect(repo.findPublicDoctorById).not.toHaveBeenCalled();
  });
});

describe("createDoctor", () => {
  it("rejects a duplicate email with 409", async () => {
    authRepo.staffEmailExists.mockResolvedValue(true);

    await expect(
      doctorService.createDoctor(newDoctor, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createDoctor).not.toHaveBeenCalled();
  });

  it("returns 500 when the doctor role is not seeded", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([]);

    await expect(
      doctorService.createDoctor(newDoctor, actor),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  it("maps a unique-constraint error to 409", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);
    repo.createDoctor.mockRejectedValue({ code: "P2002" });

    await expect(
      doctorService.createDoctor(newDoctor, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("hashes the password and audits the creation", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);
    repo.createDoctor.mockResolvedValue(doctorRecord);

    await doctorService.createDoctor(newDoctor, actor);

    expect(repo.createDoctor).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        email: "dana@example.com",
        passwordHash: expect.any(String),
      }),
      expect.objectContaining({ licenseNumber: "LIC-1" }),
      undefined,
      "role-3",
      expect.objectContaining({ action: "CREATE", entityType: "doctor" }),
    );
    expect(JSON.stringify(repo.createDoctor.mock.calls)).not.toContain(
      "Password123",
    );
  });
});

describe("updateDoctor", () => {
  it("returns 404 for an unknown doctor", async () => {
    repo.findDoctorById.mockResolvedValue(null);

    await expect(
      doctorService.updateDoctor(ID, { specialization: "Neurology" }, actor),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("maps a duplicate license number to 409", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    repo.updateDoctorProfile.mockRejectedValue({ code: "P2002" });

    await expect(
      doctorService.updateDoctor(ID, { licenseNumber: "LIC-2" }, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("updates the profile and audits old and new values", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    repo.updateDoctorProfile.mockResolvedValue(doctorRecord);

    await doctorService.updateDoctor(ID, { specialization: "Neurology" }, actor);

    expect(repo.updateDoctorProfile).toHaveBeenCalledWith(
      ID,
      { specialization: "Neurology" },
      expect.objectContaining({
        action: "UPDATE",
        oldValues: { specialization: "Cardiology" },
        newValues: { specialization: "Neurology" },
      }),
    );
  });
});

describe("changeStatus", () => {
  it("returns 400 when changing your own status", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);

    await expect(
      doctorService.changeStatus(ID, "suspended" as never, { staffId: ID }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(staffRepo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("does nothing when the status is unchanged", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);

    const result = await doctorService.changeStatus(ID, "active" as never, actor);

    expect(result).toEqual({ id: ID, status: "active" });
    expect(staffRepo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("updates the status of another doctor", async () => {
    repo.findDoctorById.mockResolvedValue(doctorRecord);
    staffRepo.setStaffStatus.mockResolvedValue({ id: ID, status: "inactive" });

    const result = await doctorService.changeStatus(ID, "inactive" as never, actor);

    expect(result).toEqual({ id: ID, status: "inactive" });
    expect(staffRepo.setStaffStatus).toHaveBeenCalledWith(
      ID,
      "inactive",
      expect.objectContaining({ action: "STATUS_CHANGE", entityType: "doctor" }),
    );
  });
});