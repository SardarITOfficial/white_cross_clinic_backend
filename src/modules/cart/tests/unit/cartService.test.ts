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
  findActiveCart: asyncMock(),
  findActiveCartId: asyncMock(),
  createCart: asyncMock(),
  isTestAvailable: asyncMock(),
  isPackageAvailable: asyncMock(),
  findItemByTarget: asyncMock(),
  findItem: asyncMock(),
  createItem: asyncMock(),
  incrementItemQuantity: asyncMock(),
  setItemQuantity: asyncMock(),
  deleteItem: asyncMock(),
  clearItems: asyncMock(),
};

jest.unstable_mockModule("../../cartRepository.js", () => repo);

let cartService: typeof import("../../cartService.js");

const PATIENT = "patient-1";
const TEST_ID = "11111111-1111-4111-8111-111111111111";
const PACKAGE_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const CART_ID = "44444444-4444-4444-8444-444444444444";

const availableTest = (price: string) => ({
  id: TEST_ID,
  name: "CBC",
  slug: "cbc",
  testCode: "T-1",
  price,
  compareAtPrice: null,
  image: null,
  isActive: true,
  deletedAt: null,
  category: { isActive: true, deletedAt: null },
});

beforeAll(async () => {
  cartService = await import("../../cartService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  repo.findActiveCart.mockResolvedValue(null);
});

describe("addItem", () => {
  it("rejects an unavailable medical test with 404", async () => {
    repo.isTestAvailable.mockResolvedValue(false);

    await expect(
      cartService.addItem(PATIENT, { medicalTestId: TEST_ID }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.createItem).not.toHaveBeenCalled();
  });

  it("rejects an unavailable package with 404", async () => {
    repo.isPackageAvailable.mockResolvedValue(false);

    await expect(
      cartService.addItem(PATIENT, { packageId: PACKAGE_ID }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("creates the cart and a new line with quantity 1 by default", async () => {
    repo.isTestAvailable.mockResolvedValue(true);
    repo.findActiveCartId.mockResolvedValue(null);
    repo.createCart.mockResolvedValue({ id: CART_ID });
    repo.findItemByTarget.mockResolvedValue(null);
    repo.createItem.mockResolvedValue({ id: ITEM_ID });

    await cartService.addItem(PATIENT, { medicalTestId: TEST_ID });

    expect(repo.createCart).toHaveBeenCalledWith(PATIENT);
    expect(repo.createItem).toHaveBeenCalledWith(
      CART_ID,
      { medicalTestId: TEST_ID },
      1,
    );
  });

  it("recovers when a concurrent request already created the cart", async () => {
    repo.isTestAvailable.mockResolvedValue(true);
    repo.findActiveCartId
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: CART_ID });
    repo.createCart.mockRejectedValue({ code: "P2002" });
    repo.findItemByTarget.mockResolvedValue(null);
    repo.createItem.mockResolvedValue({ id: ITEM_ID });

    await cartService.addItem(PATIENT, { medicalTestId: TEST_ID });

    expect(repo.createItem).toHaveBeenCalledWith(
      CART_ID,
      { medicalTestId: TEST_ID },
      1,
    );
  });

  it("increases the quantity of an existing line", async () => {
    repo.isPackageAvailable.mockResolvedValue(true);
    repo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    repo.findItemByTarget.mockResolvedValue({ id: ITEM_ID });
    repo.incrementItemQuantity.mockResolvedValue(true);

    await cartService.addItem(PATIENT, { packageId: PACKAGE_ID, quantity: 2 });

    expect(repo.incrementItemQuantity).toHaveBeenCalledWith(ITEM_ID, 2, 10);
    expect(repo.createItem).not.toHaveBeenCalled();
  });

  it("rejects exceeding the maximum quantity with 400", async () => {
    repo.isTestAvailable.mockResolvedValue(true);
    repo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    repo.findItemByTarget.mockResolvedValue({ id: ITEM_ID });
    repo.incrementItemQuantity.mockResolvedValue(false);

    await expect(
      cartService.addItem(PATIENT, { medicalTestId: TEST_ID, quantity: 5 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("updateItemQuantity and removeItem", () => {
  it("rejects an invalid item id with 400", async () => {
    await expect(
      cartService.updateItemQuantity(PATIENT, "not-a-uuid", 2),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 404 when the patient has no active cart", async () => {
    repo.findActiveCartId.mockResolvedValue(null);

    await expect(
      cartService.removeItem(PATIENT, ITEM_ID),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 404 when the item is not in the patient's own cart", async () => {
    repo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    repo.findItem.mockResolvedValue(null);

    await expect(
      cartService.updateItemQuantity(PATIENT, ITEM_ID, 3),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.setItemQuantity).not.toHaveBeenCalled();
  });

  it("removes an item that belongs to the patient's cart", async () => {
    repo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    repo.findItem.mockResolvedValue({ id: ITEM_ID });
    repo.deleteItem.mockResolvedValue({ id: ITEM_ID });

    await cartService.removeItem(PATIENT, ITEM_ID);

    expect(repo.findItem).toHaveBeenCalledWith(CART_ID, ITEM_ID);
    expect(repo.deleteItem).toHaveBeenCalledWith(ITEM_ID);
  });
});

describe("clearCart", () => {
  it("does nothing when there is no cart", async () => {
    repo.findActiveCartId.mockResolvedValue(null);

    await cartService.clearCart(PATIENT);

    expect(repo.clearItems).not.toHaveBeenCalled();
  });

  it("clears the items of the active cart", async () => {
    repo.findActiveCartId.mockResolvedValue({ id: CART_ID });
    repo.clearItems.mockResolvedValue({ count: 2 });

    await cartService.clearCart(PATIENT);

    expect(repo.clearItems).toHaveBeenCalledWith(CART_ID);
  });
});

describe("getCart and getCartSummary", () => {
  it("returns an empty cart when none exists", async () => {
    const cart = await cartService.getCart(PATIENT);

    expect(cart).toMatchObject({
      id: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      total: 0,
    });
  });

  it("excludes unavailable items from the totals", async () => {
    repo.findActiveCart.mockResolvedValue({
      id: CART_ID,
      items: [
        { id: "i-1", quantity: 2, medicalTest: availableTest("10.10"), package: null },
        {
          id: "i-2",
          quantity: 1,
          medicalTest: { ...availableTest("99.00"), isActive: false },
          package: null,
        },
      ],
    });

    const summary = await cartService.getCartSummary(PATIENT);

    expect(summary).toEqual({
      lineCount: 2,
      itemCount: 2,
      subtotal: 20.2,
      total: 20.2,
      hasUnavailableItems: true,
    });
  });

  it("flags an item whose category was deactivated", async () => {
    repo.findActiveCart.mockResolvedValue({
      id: CART_ID,
      items: [
        {
          id: "i-1",
          quantity: 1,
          medicalTest: {
            ...availableTest("10.00"),
            category: { isActive: false, deletedAt: null },
          },
          package: null,
        },
      ],
    });

    const cart = await cartService.getCart(PATIENT);

    expect(cart.items[0]?.isAvailable).toBe(false);
    expect(cart.total).toBe(0);
  });
});