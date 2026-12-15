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
  findPublicTestById: asyncMock(),
  findTestById: asyncMock(),
  listPublicTests: asyncMock(),
  countTests: asyncMock(),
  listFeaturedTests: asyncMock(),
  testSlugExists: asyncMock(),
  testCodeExists: asyncMock(),
  createTest: asyncMock(),
  updateTest: asyncMock(),
  setTestActive: asyncMock(),
  softDeleteTest: asyncMock(),
};

const categoryRepo = {
  findCategoryById: asyncMock(),
};

const PUBLIC_WHERE = {
  deletedAt: null,
  isActive: true,
  category: { isActive: true, deletedAt: null },
};

jest.unstable_mockModule("../../medicalTestRepository.js", () => ({
  ...repo,
  PUBLIC_WHERE,
}));
jest.unstable_mockModule(
  "../../../category/categoryRepository.js",
  () => categoryRepo,
);

let medicalTestService: typeof import("../../medicalTestService.js");

const ID = "11111111-1111-4111-8111-111111111111";
const CAT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_CAT_ID = "33333333-3333-4333-8333-333333333333";
const actor = { staffId: "admin-1" };

const testRecord = {
  id: ID,
  categoryId: CAT_ID,
  name: "CBC",
  slug: "cbc",
  testCode: "CBC01",
  shortDescription: null,
  description: null,
  preparationInstructions: null,
  sampleType: null,
  reportTime: null,
  price: "500.00",
  compareAtPrice: null,
  image: null,
  isActive: true,
  isFeatured: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  category: { id: CAT_ID, name: "Blood Tests", slug: "blood-tests" },
};

const newTest = {
  categoryId: CAT_ID,
  name: "CBC Full Panel",
  testCode: "CBC01",
  price: 500,
  compareAtPrice: 600,
};

beforeAll(async () => {
  medicalTestService = await import("../../medicalTestService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(categoryRepo).forEach((fn) => fn.mockReset());
});

describe("createTest", () => {
  it("returns 400 when the category does not exist", async () => {
    categoryRepo.findCategoryById.mockResolvedValue(null);

    await expect(
      medicalTestService.createTest(newTest, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createTest).not.toHaveBeenCalled();
  });

  it("returns 400 when the category is inactive", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: false,
    });

    await expect(
      medicalTestService.createTest(newTest, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when compare-at price is not greater than price", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: true,
    });

    await expect(
      medicalTestService.createTest({ ...newTest, compareAtPrice: 500 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createTest).not.toHaveBeenCalled();
  });

  it("returns 409 when the test code is already used", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: true,
    });
    repo.testCodeExists.mockResolvedValue(true);

    await expect(
      medicalTestService.createTest(newTest, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.createTest).not.toHaveBeenCalled();
  });

  it("returns 409 when an explicit slug is already used", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: true,
    });
    repo.testCodeExists.mockResolvedValue(false);
    repo.testSlugExists.mockResolvedValue(true);

    await expect(
      medicalTestService.createTest({ ...newTest, slug: "taken" }, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("generates the slug from the name and audits the creation", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: true,
    });
    repo.testCodeExists.mockResolvedValue(false);
    repo.testSlugExists.mockResolvedValue(false);
    repo.createTest.mockResolvedValue(testRecord);

    await medicalTestService.createTest(newTest, actor);

    expect(repo.createTest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        slug: "cbc-full-panel",
        testCode: "CBC01",
        categoryId: CAT_ID,
      }),
      expect.objectContaining({
        action: "CREATE",
        entityType: "medical_test",
        staffId: "admin-1",
      }),
    );
  });

  it("maps a unique-constraint error to 409", async () => {
    categoryRepo.findCategoryById.mockResolvedValue({
      id: CAT_ID,
      isActive: true,
    });
    repo.testCodeExists.mockResolvedValue(false);
    repo.testSlugExists.mockResolvedValue(false);
    repo.createTest.mockRejectedValue({ code: "P2002" });

    await expect(
      medicalTestService.createTest(newTest, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("updateTest", () => {
  it("returns 404 for an unknown test", async () => {
    repo.findTestById.mockResolvedValue(null);

    await expect(
      medicalTestService.updateTest(ID, { name: "New" }, actor),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 when the new compare-at price is not above the existing price", async () => {
    repo.findTestById.mockResolvedValue(testRecord);

    await expect(
      medicalTestService.updateTest(ID, { compareAtPrice: 400 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.updateTest).not.toHaveBeenCalled();
  });

  it("returns 400 when the new price reaches the existing compare-at price", async () => {
    repo.findTestById.mockResolvedValue({
      ...testRecord,
      compareAtPrice: "600.00",
    });

    await expect(
      medicalTestService.updateTest(ID, { price: 700 }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when moving to an inactive category", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    categoryRepo.findCategoryById.mockResolvedValue({
      id: OTHER_CAT_ID,
      isActive: false,
    });

    await expect(
      medicalTestService.updateTest(ID, { categoryId: OTHER_CAT_ID }, actor),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 409 when the new test code is already used", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.testCodeExists.mockResolvedValue(true);

    await expect(
      medicalTestService.updateTest(ID, { testCode: "OTHER" }, actor),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("updates only the sent fields and audits the change", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.updateTest.mockResolvedValue(testRecord);

    await medicalTestService.updateTest(ID, { name: "CBC Full" }, actor);

    expect(repo.updateTest).toHaveBeenCalledWith(
      ID,
      { name: "CBC Full" },
      expect.objectContaining({
        action: "UPDATE",
        oldValues: { name: "CBC" },
        newValues: { name: "CBC Full" },
      }),
    );
  });

  it("allows clearing compare-at price with null", async () => {
    repo.findTestById.mockResolvedValue({
      ...testRecord,
      compareAtPrice: "600.00",
    });
    repo.updateTest.mockResolvedValue(testRecord);

    await medicalTestService.updateTest(ID, { compareAtPrice: null }, actor);

    expect(repo.updateTest).toHaveBeenCalledWith(
      ID,
      { compareAtPrice: null },
      expect.anything(),
    );
  });
});

describe("changeTestStatus", () => {
  it("does nothing when the status is unchanged", async () => {
    repo.findTestById.mockResolvedValue(testRecord);

    const result = await medicalTestService.changeTestStatus(ID, true, actor);

    expect(result).toEqual({ id: ID, isActive: true });
    expect(repo.setTestActive).not.toHaveBeenCalled();
  });

  it("deactivates a test and audits it", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.setTestActive.mockResolvedValue({ id: ID, isActive: false });

    const result = await medicalTestService.changeTestStatus(
      ID,
      false,
      actor,
    );

    expect(result).toEqual({ id: ID, isActive: false });
    expect(repo.setTestActive).toHaveBeenCalledWith(
      ID,
      false,
      expect.objectContaining({ action: "STATUS_CHANGE" }),
    );
  });
});

describe("deleteTest", () => {
  it("returns 404 for an unknown test", async () => {
    repo.findTestById.mockResolvedValue(null);

    await expect(medicalTestService.deleteTest(ID, actor)).rejects.toMatchObject(
      { statusCode: 404 },
    );
  });

  it("soft deletes a test", async () => {
    repo.findTestById.mockResolvedValue(testRecord);
    repo.softDeleteTest.mockResolvedValue({ id: ID });

    await medicalTestService.deleteTest(ID, actor);

    expect(repo.softDeleteTest).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ action: "DELETE", entityId: ID }),
    );
  });
});

describe("public reads", () => {
  it("lists tests with pagination", async () => {
    repo.listPublicTests.mockResolvedValue([testRecord]);
    repo.countTests.mockResolvedValue(45);

    const result = await medicalTestService.listTests({ page: 2, limit: 20 });

    expect(repo.listPublicTests).toHaveBeenCalledWith(PUBLIC_WHERE, 20, 20);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
    });
  });

  it("returns 400 for a malformed category filter", async () => {
    await expect(
      medicalTestService.listTests({
        page: 1,
        limit: 20,
        categoryId: "not-a-uuid",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("filters the list by category", async () => {
    repo.listPublicTests.mockResolvedValue([]);
    repo.countTests.mockResolvedValue(0);

    await medicalTestService.listTests({
      page: 1,
      limit: 20,
      categoryId: CAT_ID,
    });

    expect(repo.listPublicTests).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: CAT_ID }),
      0,
      20,
    );
  });

  it("passes the limit through for featured tests", async () => {
    repo.listFeaturedTests.mockResolvedValue([testRecord]);

    const result = await medicalTestService.getFeaturedTests(12);

    expect(repo.listFeaturedTests).toHaveBeenCalledWith(12);
    expect(result).toHaveLength(1);
  });

  it("returns 400 for an invalid A-Z letter", async () => {
    await expect(
      medicalTestService.listAlphabetical({ page: 1, limit: 50, letter: "AB" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("filters the A-Z list by letter", async () => {
    repo.listPublicTests.mockResolvedValue([]);
    repo.countTests.mockResolvedValue(0);

    await medicalTestService.listAlphabetical({
      page: 1,
      limit: 50,
      letter: "B",
    });

    expect(repo.listPublicTests).toHaveBeenCalledWith(
      expect.objectContaining({
        name: { startsWith: "B", mode: "insensitive" },
      }),
      0,
      50,
    );
  });

  it("returns 400 when the search query is missing", async () => {
    await expect(
      medicalTestService.searchTests({ page: 1, limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 when the search query is too long", async () => {
    await expect(
      medicalTestService.searchTests({
        page: 1,
        limit: 20,
        q: "a".repeat(101),
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("searches name, test code and short description", async () => {
    repo.listPublicTests.mockResolvedValue([testRecord]);
    repo.countTests.mockResolvedValue(1);

    const result = await medicalTestService.searchTests({
      page: 1,
      limit: 20,
      q: "cbc",
    });

    expect(repo.listPublicTests).toHaveBeenCalledWith(
      expect.objectContaining({
        OR: [
          { name: { contains: "cbc", mode: "insensitive" } },
          { testCode: { contains: "cbc", mode: "insensitive" } },
          { shortDescription: { contains: "cbc", mode: "insensitive" } },
        ],
      }),
      0,
      20,
    );
    expect(result.items).toHaveLength(1);
  });

  it("returns 404 when the public test does not exist", async () => {
    repo.findPublicTestById.mockResolvedValue(null);

    await expect(medicalTestService.getTest(ID)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("returns 400 for a malformed id", async () => {
    await expect(
      medicalTestService.getTest("not-a-uuid"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns the public test details", async () => {
    repo.findPublicTestById.mockResolvedValue(testRecord);

    const result = await medicalTestService.getTest(ID);

    expect(result.testCode).toBe("CBC01");
  });
});