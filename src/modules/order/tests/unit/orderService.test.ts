import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";
import type { AuthenticatedUser } from "../../../auth/authTypes.js";
import type { CheckoutLine, NewOrderData } from "../../orderTypes.js";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const repo = {
  checkout: asyncMock(),
  findOrderById: asyncMock(),
  listOrders: asyncMock(),
  countOrders: asyncMock(),
  updateStatus: asyncMock(),
  countByStatus: asyncMock(),
  sumPaidTotal: asyncMock(),
};

jest.unstable_mockModule("../../orderRepository.js", () => repo);

let orderService: typeof import("../../orderService.js");

const ORDER_ID = "55555555-5555-4555-8555-555555555555";
const ACTOR = { staffId: "staff-1" };

const line = (price: string, quantity: number, isAvailable = true): CheckoutLine => ({
  quantity,
  isAvailable,
  medicalTest: { id: "test-1", name: "CBC", testCode: "T-1", price },
  package: null,
});

const order = {
  id: ORDER_ID,
  patientId: "patient-1",
  orderStatus: "pending",
  subtotal: "20.20",
  discountAmount: "0",
  taxAmount: "0",
  totalAmount: "20.20",
  items: [],
};

const useCart = (lines: CheckoutLine[]) =>
  repo.checkout.mockImplementation(async (...args) => {
    const build = args[1] as (l: CheckoutLine[]) => NewOrderData;
    const data = build(lines);
    return { ...order, ...data, items: data.items };
  });

beforeAll(async () => {
  orderService = await import("../../orderService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
});

describe("checkout", () => {
  it("calculates totals from current prices", async () => {
    useCart([line("10.10", 2)]);

    const result = await orderService.checkout("patient-1", {});

    expect(result).toMatchObject({ subtotal: 20.2, totalAmount: 20.2 });
    expect(result.items[0]).toMatchObject({ itemCode: "T-1", subtotal: 20.2 });
  });

  it("rejects an empty cart with 400", async () => {
    useCart([]);
    await expect(orderService.checkout("patient-1", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects when there is no active cart", async () => {
    repo.checkout.mockResolvedValue(null);
    await expect(orderService.checkout("patient-1", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects an unavailable item with 409", async () => {
    useCart([line("10.00", 1, false)]);
    await expect(orderService.checkout("patient-1", {})).rejects.toMatchObject({
      statusCode: 409,
    });
  });
});

describe("order access", () => {
  it("hides another patient's order", async () => {
    repo.findOrderById.mockResolvedValue(order);
    const other = { id: "patient-2", kind: "patient" } as AuthenticatedUser;

    await expect(orderService.getOrder(ORDER_ID, other)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe("updateStatus", () => {
  it("updates an allowed transition", async () => {
    repo.findOrderById.mockResolvedValue(order);
    repo.updateStatus.mockResolvedValue(true);

    await expect(
      orderService.updateStatus(ORDER_ID, "processing", ACTOR),
    ).resolves.toEqual({ id: ORDER_ID, orderStatus: "processing" });
  });

  it("rejects a disallowed transition with 409", async () => {
    repo.findOrderById.mockResolvedValue(order);

    await expect(
      orderService.updateStatus(ORDER_ID, "completed", ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.updateStatus).not.toHaveBeenCalled();
  });
});

describe("getStatistics", () => {
  it("fills missing statuses with zero", async () => {
    repo.countByStatus.mockResolvedValue([
      { orderStatus: "pending", _count: { _all: 2 } },
    ]);
    repo.sumPaidTotal.mockResolvedValue({ _sum: { totalAmount: null } });

    await expect(orderService.getStatistics({})).resolves.toEqual({
      totalOrders: 2,
      byStatus: { pending: 2, processing: 0, completed: 0, cancelled: 0 },
      totalRevenue: 0,
    });
  });

  it("rejects an invalid date with 400", async () => {
    await expect(
      orderService.getStatistics({ dateFrom: "2026-02-30" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
