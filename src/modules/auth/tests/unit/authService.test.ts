import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";
import bcrypt from "bcryptjs";

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET = "test-secret";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const repo = {
  patientEmailExists: asyncMock(),
  createPatient: asyncMock(),
  createAuthToken: asyncMock(),
  findPatientCredentials: asyncMock(),
  findPatientById: asyncMock(),
  createRefreshToken: asyncMock(),
  findRefreshToken: asyncMock(),
  revokeRefreshToken: asyncMock(),
  revokeAllRefreshTokens: asyncMock(),
};

jest.unstable_mockModule("../../authRepository.js", () => repo);
jest.unstable_mockModule("../../../../shared/utils/mailer.js", () => ({
  sendVerificationEmail: asyncMock(),
  sendPasswordResetEmail: asyncMock(),
}));

let authService: typeof import("../../authService.js");

const passwordHash = bcrypt.hashSync("Password123", 4);
const credentials = {
  id: "patient-1",
  passwordHash,
  status: "active",
  deletedAt: null,
  emailVerifiedAt: new Date(),
};
const login = { email: "jane@example.com", password: "Password123" };

beforeAll(async () => {
  authService = await import("../../authService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("registerPatient", () => {
  it("rejects a duplicate email with 409", async () => {
    repo.patientEmailExists.mockResolvedValue(true);

    await expect(
      authService.registerPatient({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        password: "Password123",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createPatient).not.toHaveBeenCalled();
  });
});

describe("loginPatient", () => {
  it("rejects an unknown email with 401", async () => {
    repo.findPatientCredentials.mockResolvedValue(null);

    await expect(authService.loginPatient(login)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("rejects a wrong password with 401", async () => {
    repo.findPatientCredentials.mockResolvedValue(credentials);

    await expect(
      authService.loginPatient({ ...login, password: "WrongPassword1" }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("rejects a suspended account with 403", async () => {
    repo.findPatientCredentials.mockResolvedValue({
      ...credentials,
      status: "suspended",
    });

    await expect(authService.loginPatient(login)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects an unverified email with 403", async () => {
    repo.findPatientCredentials.mockResolvedValue({
      ...credentials,
      emailVerifiedAt: null,
    });

    await expect(authService.loginPatient(login)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns tokens and stores a hashed refresh token on success", async () => {
    repo.findPatientCredentials.mockResolvedValue(credentials);
    repo.findPatientById.mockResolvedValue({ id: "patient-1" });
    repo.createRefreshToken.mockResolvedValue({});

    const result = await authService.loginPatient(login);

    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(repo.createRefreshToken).toHaveBeenCalledTimes(1);
  });
});

describe("refreshSession", () => {
  it("revokes every session when a revoked token is reused", async () => {
    repo.findRefreshToken.mockResolvedValue({
      id: "rt-1",
      patientId: "patient-1",
      staffId: null,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    repo.revokeAllRefreshTokens.mockResolvedValue({ count: 1 });

    await expect(
      authService.refreshSession("patient", "raw-token"),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(repo.revokeAllRefreshTokens).toHaveBeenCalledWith({
      patientId: "patient-1",
    });
  });
});