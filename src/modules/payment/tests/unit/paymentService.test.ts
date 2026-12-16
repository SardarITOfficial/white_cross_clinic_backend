import {
  jest,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
} from "@jest/globals";
import type { AuthenticatedUser } from "../../../auth/authTypes.js";

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_SECRET = "test-secret";
process.env.STRIPE_CURRENCY = "usd";
process.env.LOG_LEVEL = "silent";

const asyncMock = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();

const repo = {
  findOrder: asyncMock(),
  findPaymentById: asyncMock(),
  findByIntentId: asyncMock(),
  findLatestOpenPayment: asyncMock(),
  countOrderPayments: asyncMock(),
  createPayment: asyncMock(),
  reopenPayment: asyncMock(),
  setPaymentStatus: asyncMock(),
  createPendingRefund: asyncMock(),
  applyRefundStatus: asyncMock(),
};
const gateway = {
  GatewayError: class extends Error {},
  createIntent: asyncMock(),
  retrieveIntent: asyncMock(),
  cancelIntent: asyncMock(),
  createRefund: asyncMock(),
};

jest.unstable_mockModule("../../paymentRepository.js", () => repo);
jest.unstable_mockModule("../../paymentGateway.js", () => gateway);

let paymentService: typeof import("../../paymentService.js");
let refundService: typeof import("../../refundService.js");

const ORDER_ID = "55555555-5555-4555-8555-555555555555";
const PAYMENT_ID = "66666666-6666-4666-8666-666666666666";
const patient = { id: "patient-1", kind: "patient" } as AuthenticatedUser;

const order = {
  id: ORDER_ID,
  orderNumber: "ORD-1",
  patientId: "patient-1",
  totalAmount: "20.20",
  orderStatus: "pending",
  paymentStatus: "pending",
};
const payment = {
  id: PAYMENT_ID,
  orderId: ORDER_ID,
  patientId: "patient-1",
  paymentIntentId: "pi_1",
  amount: "20.20",
  currency: "usd",
  status: "succeeded",
};

beforeAll(async () => {
  paymentService = await import("../../paymentService.js");
  refundService = await import("../../refundService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  [gateway.createIntent, gateway.retrieveIntent, gateway.createRefund].forEach(
    (fn) => fn.mockReset(),
  );
  repo.findOrder.mockResolvedValue(order);
});

describe("createIntent", () => {
  it("charges the order total in minor units", async () => {
    repo.findLatestOpenPayment.mockResolvedValue(null);
    repo.countOrderPayments.mockResolvedValue(0);
    repo.createPayment.mockResolvedValue(payment);
    gateway.createIntent.mockResolvedValue({ id: "pi_1", clientSecret: "s" });

    const result = await paymentService.createIntent(ORDER_ID, patient);

    expect(result).toMatchObject({ created: true, clientSecret: "s" });
    expect(gateway.createIntent.mock.calls[0]?.[0]).toMatchObject({
      amount: 2020,
      currency: "usd",
    });
  });

  it("rejects a paid order with 409", async () => {
    repo.findOrder.mockResolvedValue({ ...order, paymentStatus: "paid" });
    await expect(
      paymentService.createIntent(ORDER_ID, patient),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("hides another patient's order", async () => {
    repo.findOrder.mockResolvedValue({ ...order, patientId: "patient-2" });
    await expect(
      paymentService.createIntent(ORDER_ID, patient),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("createRefund", () => {
  it("rejects more than the remaining amount", async () => {
    repo.findPaymentById.mockResolvedValue(payment);
    repo.createPendingRefund.mockImplementation(async (...args) => {
      (args[1] as (reserved: number[]) => unknown)([15]);
    });

    await expect(
      refundService.createRefund(
        { paymentId: PAYMENT_ID, amount: 10 },
        { staffId: "staff-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(gateway.createRefund).not.toHaveBeenCalled();
  });
});
