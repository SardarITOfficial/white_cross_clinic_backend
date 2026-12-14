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
  findStaffById: asyncMock(),
  listStaff: asyncMock(),
  countStaff: asyncMock(),
  createStaff: asyncMock(),
  updateStaff: asyncMock(),
  setStaffStatus: asyncMock(),
  replaceStaffRoles: asyncMock(),
  softDeleteStaff: asyncMock(),
};

const authRepo = {
  staffEmailExists: asyncMock(),
  findRolesByNames: asyncMock(),
};

jest.unstable_mockModule("../../staffRepository.js", () => repo);
jest.unstable_mockModule("../../../auth/authRepository.js", () => authRepo);
jest.unstable_mockModule("../../../../../generated/prisma/client.js", () => ({
  AccountStatus: { active: "active", inactive: "inactive", suspended: "suspended" },
}));

let staffService: typeof import("../../staffService.js");

const ID = "11111111-1111-4111-8111-111111111111";
const actor = { staffId: "admin-1" };

const staffRecord = {
  id: ID,
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  phone: null,
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
  staffRoles: [{ role: { id: "role-2", name: "receptionist" } }],
  profile: {
    employeeId: "EMP-1",
    designation: "Front desk",
    department: "Reception",
    profileImage: null,
    joinedAt: null,
  },
  doctorProfile: null,
};

const newStaff = {
  firstName: "Sam",
  lastName: "Staff",
  email: "sam@example.com",
  password: "Password123",
  roles: ["receptionist"],
  employeeId: "EMP-1",
};

beforeAll(async () => {
  staffService = await import("../../staffService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(authRepo).forEach((fn) => fn.mockReset());
});

describe("createStaff", () => {
  it("rejects the doctor role with 400", async () => {
    await expect(
      staffService.createStaff({ ...newStaff, roles: ["doctor"] }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createStaff).not.toHaveBeenCalled();
  });

  it("rejects a duplicate email with 409", async () => {
    authRepo.staffEmailExists.mockResolvedValue(true);

    await expect(
      staffService.createStaff(newStaff, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createStaff).not.toHaveBeenCalled();
  });

  it("rejects an unknown role with 400", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([]);

    await expect(
      staffService.createStaff(newStaff, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("maps a unique-constraint error to 409", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([
      { id: "role-2", name: "receptionist" },
    ]);
    repo.createStaff.mockRejectedValue({ code: "P2002" });

    await expect(
      staffService.createStaff(newStaff, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("stores a hashed password, never the plain one", async () => {
    authRepo.staffEmailExists.mockResolvedValue(false);
    authRepo.findRolesByNames.mockResolvedValue([
      { id: "role-2", name: "receptionist" },
    ]);
    repo.createStaff.mockResolvedValue(staffRecord);

    const result = await staffService.createStaff(newStaff, actor);

    expect(repo.createStaff).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        email: "sam@example.com",
        passwordHash: expect.any(String),
      }),
      expect.objectContaining({ employeeId: "EMP-1" }),
      ["role-2"],
      expect.objectContaining({ action: "CREATE", staffId: "admin-1" }),
    );
    expect(JSON.stringify(repo.createStaff.mock.calls)).not.toContain(
      "Password123",
    );
    expect(result.roles).toEqual(["receptionist"]);
  });
});

describe("updateStaff", () => {
  it("returns 400 when a new profile has no employee ID", async () => {
    repo.findStaffById.mockResolvedValue({ ...staffRecord, profile: null });

    await expect(
      staffService.updateStaff(ID, { department: "Lab" }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.updateStaff).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown staff member", async () => {
    repo.findStaffById.mockResolvedValue(null);

    await expect(
      staffService.updateStaff(ID, { firstName: "Samuel" }, actor),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("updates an existing profile and audits the change", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.updateStaff.mockResolvedValue(staffRecord);

    await staffService.updateStaff(ID, { firstName: "Samuel" }, actor);

    expect(repo.updateStaff).toHaveBeenCalledWith(
      ID,
      { firstName: "Samuel" },
      {},
      true,
      expect.objectContaining({
        action: "UPDATE",
        oldValues: { firstName: "Sam" },
        newValues: { firstName: "Samuel" },
      }),
    );
  });
});

describe("changeStatus", () => {
  it("returns 400 when changing your own status", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    await expect(
      staffService.changeStatus(ID, "suspended" as never, { staffId: ID }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("does nothing when the status is unchanged", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    const result = await staffService.changeStatus(
      ID,
      "active" as never,
      actor,
    );

    expect(result).toEqual({ id: ID, status: "active" });
    expect(repo.setStaffStatus).not.toHaveBeenCalled();
  });

  it("updates the status of another staff member", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.setStaffStatus.mockResolvedValue({ id: ID, status: "suspended" });

    const result = await staffService.changeStatus(
      ID,
      "suspended" as never,
      actor,
    );

    expect(result).toEqual({ id: ID, status: "suspended" });
    expect(repo.setStaffStatus).toHaveBeenCalledWith(
      ID,
      "suspended",
      expect.objectContaining({ action: "STATUS_CHANGE" }),
    );
  });
});

describe("changeRoles", () => {
  it("returns 400 when removing your own admin role", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    await expect(
      staffService.changeRoles(ID, ["receptionist"], { staffId: ID }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 for an unknown role", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([]);

    await expect(
      staffService.changeRoles(ID, ["ghost"], actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 409 when assigning doctor without a doctor profile", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-3", name: "doctor" }]);

    await expect(
      staffService.changeRoles(ID, ["doctor"], actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.replaceStaffRoles).not.toHaveBeenCalled();
  });

  it("replaces the roles for another staff member", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    authRepo.findRolesByNames.mockResolvedValue([{ id: "role-1", name: "admin" }]);
    repo.replaceStaffRoles.mockResolvedValue({
      ...staffRecord,
      staffRoles: [{ role: { id: "role-1", name: "admin" } }],
    });

    const result = await staffService.changeRoles(ID, ["admin"], actor);

    expect(repo.replaceStaffRoles).toHaveBeenCalledWith(
      ID,
      ["role-1"],
      expect.objectContaining({
        oldValues: { roles: ["receptionist"] },
        newValues: { roles: ["admin"] },
      }),
    );
    expect(result.roles).toEqual(["admin"]);
  });
});

describe("deleteStaff", () => {
  it("returns 400 when deleting yourself", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);

    await expect(
      staffService.deleteStaff(ID, { staffId: ID }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.softDeleteStaff).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown staff member", async () => {
    repo.findStaffById.mockResolvedValue(null);

    await expect(staffService.deleteStaff(ID, actor)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("soft deletes another staff member", async () => {
    repo.findStaffById.mockResolvedValue(staffRecord);
    repo.softDeleteStaff.mockResolvedValue({ id: ID });

    await staffService.deleteStaff(ID, actor);

    expect(repo.softDeleteStaff).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ action: "DELETE", entityId: ID }),
    );
  });
});