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
  findPublicPackageById: asyncMock(),
  findPackageById: asyncMock(),
  listPublicPackages: asyncMock(),
  countPackages: asyncMock(),
  listFeaturedPackages: asyncMock(),
  packageSlugExists: asyncMock(),
  packageCodeExists: asyncMock(),
  createPackage: asyncMock(),
  updatePackage: asyncMock(),
  setPackageActive: asyncMock(),
  softDeletePackage: asyncMock(),
  findExistingTestIds: asyncMock(),
  listPackageTestIds: asyncMock(),
  listPublicPackageTests: asyncMock(),
  listAllPackageTests: asyncMock(),
  replacePackageTests: asyncMock(),
};

const categoryRepo = {
  findCategoryById: asyncMock(),
};

const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  OR: [{ categoryId: null }, { category: { isActive: true, deletedAt: null } }],
};

jest.unstable_mockModule("../../packageRepository.js", () => ({
  ...repo,
  PUBLIC_WHERE,
}));
jest.unstable_mockModule(
  "../../../category/categoryRepository.js",
  () => categoryRepo,
);

let packageService: typeof import("../../packageService.js");

const ID = "11111111-1111-4111-8111-111111111111";
const CAT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_CAT_ID = "33333333-3333-4333-8333-333333333333";
const TEST_1 = "44444444-4444-4444-8444-444444444444";
const TEST_2 = "55555555-5555-4555-8555-555555555555";
const actor = { staffId: "admin-1" };

const packageRecord = {
  id: ID,
  categoryId: CAT_ID,
  name: "Full Body",
  slug: "full-body",
  packageCode: "FB01",
  shortDescription: null,
  description: null,
  preparationInstructions: null,
  price: "1000.00",
  compareAtPrice: null,
  image: null,
  isActive: true,
  isFeatured: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: CAT_ID, name: "Packages", slug: "packages" },
};

const newPackage = {
  categoryId: CAT_ID,
  name: "Full Body Check",
  packageCode: "FB01",
  price: 1000,
  compareAtPrice: 1200,
};

const usableCategory = () =>
  categoryRepo.findCategoryById.mockResolvedValue({
    id: CAT_ID,
    isActive: true,
  });

beforeAll(async () => {
  packageService = await import("../../packageService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(categoryRepo).forEach((fn) => fn.mockReset());
});

describe("createPackage", () => {
  it("returns 400 when the category does not exist", async () => {
    categoryRepo.findCategoryById.mockResolvedValue(null);

    await expect(
      packageService.createPackage(newPackage, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createPackage).not.toHaveBeenCalled();
  });

  it("returns 400 when the category is inactive", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: false,
    });

    await expect(
      packageService.createPackage(newPackage, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when compare-at price is not greater than price", async () => {
    usableCategory();

    await expect(
      packageService.createPackage({ ...newPackage, compareAtPrice: 1000 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createPackage).not.toHaveBeenCalled();
  });

  it("returns 409 when the package code is already used", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(true);

    await expect(
      packageService.createPackage(newPackage, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createPackage).not.toHaveBeenCalled();
  });

  it("returns 409 when an explicit slug is already used", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(false);
    repo.packageSlugExists.mockResolvedValue(true);

    await expect(
      packageService.createPackage({ ...newPackage, slug: "taken" }, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("does not check the category when none is given", async () => {
    repo.packageCodeExists.mockResolvedValue(false);
    repo.packageSlugExists.mockResolvedValue(false);
    repo.createPackage.mockResolvedValue(packageRecord);

    await packageService.createPackage(
      { name: "No Category", packageCode: "NC01", price: 100 },
      actor,
    );

    expect(categoryRepo.findCategoryById).not.toHaveBeenCalled();
    expect(repo.createPackage).toHaveBeenCalledTimes(1);
  });

  it("generates the slug from the name and audits the creation", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(false);
    repo.packageSlugExists.mockResolvedValue(false);
    repo.createPackage.mockResolvedValue(packageRecord);

    await packageService.createPackage(newPackage, actor);

    expect(repo.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        slug: "full-body-check",
        packageCode: "FB01",
        categoryId: CAT_ID,
      }),
      expect.objectContaining({
        action: "CREATE",
        entityType: "package",
        staffId: "admin-1",
      }),
    );
  });

  it("maps a unique-constraint error to 409", async () => {
    usableCategory();
    repo.packageCodeExists.mockResolvedValue(false);
    repo.packageSlugExists.mockResolvedValue(false);
    repo.createPackage.mockRejectedValue({ code: "P2002" });

    await expect(
      packageService.createPackage(newPackage, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("updatePackage", () => {
  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    await expect(
      packageService.updatePackage(ID, { name: "New" }, actor),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 when the new compare-at price is not above the existing price", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);

    await expect(
      packageService.updatePackage(ID, { compareAtPrice: 900 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.updatePackage).not.toHaveBeenCalled();
  });

  it("returns 400 when the new price reaches the existing compare-at price", async () => {
    repo.findPackageById.mockResolvedValue({
      ...packageRecord,
      compareAtPrice: "1200.00",
    });

    await expect(
      packageService.updatePackage(ID, { price: 1500 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when moving to an inactive category", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    categoryRepo.findCategoryById.mockResolvedValue({
      id: OTHER_CAT_ID,
      isActive: false,
    });

    await expect(
      packageService.updatePackage(ID, { categoryId: OTHER_CAT_ID }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 409 when the new package code is already used", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.packageCodeExists.mockResolvedValue(true);

    await expect(
      packageService.updatePackage(ID, { packageCode: "OTHER" }, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("updates only the sent fields and audits the change", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.updatePackage.mockResolvedValue(packageRecord);

    await packageService.updatePackage(ID, { name: "Full Body Plus" }, actor);

    expect(repo.updatePackage).toHaveBeenCalledWith(
      ID,
      { name: "Full Body Plus" },
      expect.objectContaining({
        action: "UPDATE",
        oldValues: { name: "Full Body" },
        newValues: { name: "Full Body Plus" },
      }),
    );
  });

  it("allows clearing the category with null without a category check", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.updatePackage.mockResolvedValue(packageRecord);

    await packageService.updatePackage(ID, { categoryId: null }, actor);

    expect(categoryRepo.findCategoryById).not.toHaveBeenCalled();
    expect(repo.updatePackage).toHaveBeenCalledWith(
      ID,
      { categoryId: null },
      expect.anything(),
    );
  });

  it("allows clearing compare-at price with null", async () => {
    repo.findPackageById.mockResolvedValue({
      ...packageRecord,
      compareAtPrice: "1200.00",
    });
    repo.updatePackage.mockResolvedValue(packageRecord);

    await packageService.updatePackage(ID, { compareAtPrice: null }, actor);

    expect(repo.updatePackage).toHaveBeenCalledWith(
      ID,
      { compareAtPrice: null },
      expect.anything(),
    );
  });
});

describe("changePackageStatus", () => {
  it("does nothing when the status is unchanged", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);

    const result = await packageService.changePackageStatus(ID, true, actor);

    expect(result).toEqual({ id: ID, isActive: true });
    expect(repo.setPackageActive).not.toHaveBeenCalled();
  });

  it("deactivates a package and audits it", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.setPackageActive.mockResolvedValue({ id: ID, isActive: false });

    const result = await packageService.changePackageStatus(ID, false, actor);

    expect(result).toEqual({ id: ID, isActive: false });
    expect(repo.setPackageActive).toHaveBeenCalledWith(
      ID,
      false,
      expect.objectContaining({ action: "STATUS_CHANGE" }),
    );
  });
});

describe("replacePackageTests", () => {
  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    await expect(
      packageService.replacePackageTests(ID, [TEST_1], actor),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.replacePackageTests).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed test id", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);

    await expect(
      packageService.replacePackageTests(ID, ["not-a-uuid"], actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when some medical tests do not exist", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.findExistingTestIds.mockResolvedValue([TEST_1]);

    await expect(
      packageService.replacePackageTests(ID, [TEST_1, TEST_2], actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.replacePackageTests).not.toHaveBeenCalled();
  });

  it("replaces the tests, audits old and new ids, and returns the new list", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.findExistingTestIds.mockResolvedValue([TEST_1, TEST_2]);
    repo.listPackageTestIds.mockResolvedValue([TEST_1]);
    repo.replacePackageTests.mockResolvedValue(undefined);
    repo.listAllPackageTests.mockResolvedValue([{ id: TEST_1 }, { id: TEST_2 }]);

    const result = await packageService.replacePackageTests(
      ID,
      [TEST_1, TEST_2],
      actor,
    );

    expect(repo.replacePackageTests).toHaveBeenCalledWith(
      ID,
      [TEST_1, TEST_2],
      expect.objectContaining({
        action: "UPDATE",
        entityType: "package",
        oldValues: { testIds: [TEST_1] },
        newValues: { testIds: [TEST_1, TEST_2] },
      }),
    );
    expect(result).toHaveLength(2);
  });

  it("removes duplicate ids before saving", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.findExistingTestIds.mockResolvedValue([TEST_1]);
    repo.listPackageTestIds.mockResolvedValue([]);
    repo.replacePackageTests.mockResolvedValue(undefined);
    repo.listAllPackageTests.mockResolvedValue([{ id: TEST_1 }]);

    await packageService.replacePackageTests(ID, [TEST_1, TEST_1], actor);

    expect(repo.replacePackageTests).toHaveBeenCalledWith(
      ID,
      [TEST_1],
      expect.anything(),
    );
  });
});

describe("deletePackage", () => {
  it("returns 404 for an unknown package", async () => {
    repo.findPackageById.mockResolvedValue(null);

    await expect(packageService.deletePackage(ID, actor)).rejects.toMatchObject(
      { statusCode: 404 },
    );
  });

  it("soft deletes a package", async () => {
    repo.findPackageById.mockResolvedValue(packageRecord);
    repo.softDeletePackage.mockResolvedValue({ id: ID });

    await packageService.deletePackage(ID, actor);

    expect(repo.softDeletePackage).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ action: "DELETE", entityId: ID }),
    );
  });
});

describe("public reads", () => {
  it("lists packages with pagination", async () => {
    repo.listPublicPackages.mockResolvedValue([packageRecord]);
    repo.countPackages.mockResolvedValue(45);

    const result = await packageService.listPackages({ page: 2, limit: 20 });

    expect(repo.listPublicPackages).toHaveBeenCalledWith(PUBLIC_WHERE, 20, 20);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
    });
  });

  it("returns 400 for a malformed category filter", async () => {
    await expect(
      packageService.listPackages({
        page: 1,
        limit: 20,
        categoryId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("filters the list by category", async () => {
    repo.listPublicPackages.mockResolvedValue([]);
    repo.countPackages.mockResolvedValue(0);

    await packageService.listPackages({
      page: 1,
      limit: 20,
      categoryId: CAT_ID,
    });

    expect(repo.listPublicPackages).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: CAT_ID }),
      0,
      20,
    );
  });

  it("passes the limit through for featured packages", async () => {
    repo.listFeaturedPackages.mockResolvedValue([packageRecord]);

    const result = await packageService.getFeaturedPackages(12);

    expect(repo.listFeaturedPackages).toHaveBeenCalledWith(12);
    expect(result).toHaveLength(1);
  });

  it("returns 400 when the search query is missing", async () => {
    await expect(
      packageService.searchPackages({ page: 1, limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when the search query is too long", async () => {
    await expect(
      packageService.searchPackages({ page: 1, limit: 20, q: "a".repeat(101) }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("searches name, package code and short description inside AND", async () => {
    repo.listPublicPackages.mockResolvedValue([packageRecord]);
    repo.countPackages.mockResolvedValue(1);

    const result = await packageService.searchPackages({
      page: 1,
      limit: 20,
      q: "full",
    });

    expect(repo.listPublicPackages).toHaveBeenCalledWith(
      expect.objectContaining({
        OR: PUBLIC_WHERE.OR,
        AND: [
          {
            OR: [
              { name: { contains: "full", mode: "insensitive" } },
              { packageCode: { contains: "full", mode: "insensitive" } },
              { shortDescription: { contains: "full", mode: "insensitive" } },
            ],
          },
        ],
      }),
      0,
      20,
    );
    expect(result.items).toHaveLength(1);
  });

  it("returns 404 when the public package does not exist", async () => {
    repo.findPublicPackageById.mockResolvedValue(null);

    await expect(packageService.getPackage(ID)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("returns 400 for a malformed id", async () => {
    await expect(packageService.getPackage("not-a-uuid")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the public package details", async () => {
    repo.findPublicPackageById.mockResolvedValue(packageRecord);

    const result = await packageService.getPackage(ID);

    expect(result.packageCode).toBe("FB01");
  });

  it("returns 404 for the tests of a non-public package", async () => {
    repo.findPublicPackageById.mockResolvedValue(null);

    await expect(packageService.getPackageTests(ID)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(repo.listPublicPackageTests).not.toHaveBeenCalled();
  });

  it("returns the public tests of a package", async () => {
    repo.findPublicPackageById.mockResolvedValue(packageRecord);
    repo.listPublicPackageTests.mockResolvedValue([{ id: TEST_1 }]);

    const result = await packageService.getPackageTests(ID);

    expect(repo.listPublicPackageTests).toHaveBeenCalledWith(ID);
    expect(result).toHaveLength(1);
  });
});