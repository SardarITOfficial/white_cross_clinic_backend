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
  createCoupon: asyncMock(),
  findCouponById: asyncMock(),
  findCouponByCode: asyncMock(),
  listCoupons: asyncMock(),
  countCoupons: asyncMock(),
  updateCoupon: asyncMock(),
  setActive: asyncMock(),
  deleteCoupon: asyncMock(),
  countUsages: asyncMock(),
  listUsages: asyncMock(),
  countPatientUsages: asyncMock(),
  countPatientUsagesByCoupon: asyncMock(),
  listAvailableCandidates: asyncMock(),
};

jest.unstable_mockModule("../../couponRepository.js", () => repo);

let service: typeof import("../../couponService.js");

const COUPON_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THIRD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PATIENT = "patient-1";
const ACTOR = { staffId: "staff-admin" };

const couponRecord = (overrides: Record<string, unknown> = {}) => ({
  id: COUPON_ID,
  code: "WELCOME10",
  description: null,
  discountType: "percentage",
  discountValue: "10.00",
  minimumOrderAmount: null,
  maximumDiscount: null,
  usageLimit: null,
  perPatientLimit: null,
  startsAt: null,
  expiresAt: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  _count: { usages: 0 },
  ...overrides,
});

const createRequest = (overrides: Record<string, unknown> = {}) => ({
  code: " welcome10 ",
  discountType: "percentage" as const,
  discountValue: 10,
  ...overrides,
});

const daysFromNow = (days: number): Date =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000);

beforeAll(async () => {
  service = await import("../../couponService.js");
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  repo.countPatientUsages.mockResolvedValue(0);
});

describe("createCoupon", () => {
  it("rejects a percentage above 100 with 400", async () => {
    await expect(
      service.createCoupon(createRequest({ discountValue: 150 }), ACTOR),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.createCoupon).not.toHaveBeenCalled();
  });

  it("rejects expiresAt before startsAt with 400", async () => {
    await expect(
      service.createCoupon(
        createRequest({ startsAt: daysFromNow(5), expiresAt: daysFromNow(1) }),
        ACTOR,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 409 for a duplicate code", async () => {
    repo.createCoupon.mockRejectedValue({ code: "P2002" });

    await expect(
      service.createCoupon(createRequest(), ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("uppercases the code defaults the optional fields and audits the create", async () => {
    repo.createCoupon.mockResolvedValue(couponRecord());

    const result = await service.createCoupon(createRequest(), ACTOR);

    const [data, audit] = repo.createCoupon.mock.calls[0] ?? [];
    expect(data).toMatchObject({
      code: "WELCOME10",
      description: null,
      minimumOrderAmount: null,
      usageLimit: null,
      isActive: true,
    });
    expect(audit).toMatchObject({
      staffId: "staff-admin",
      action: "CREATE",
      entityType: "coupon",
      entityId: (data as { id: string }).id,
    });
    expect(result).toMatchObject({ code: "WELCOME10", discountValue: 10, usageCount: 0 });
  });
});

describe("listCoupons", () => {
  it("rejects an invalid status with 400", async () => {
    await expect(
      service.listCoupons({ page: 1, limit: 20, status: "nope" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects dateFrom after dateTo with 400", async () => {
    await expect(
      service.listCoupons({
        page: 1,
        limit: 20,
        dateFrom: "2026-12-31",
        dateTo: "2026-12-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("builds filters and paginates", async () => {
    repo.listCoupons.mockResolvedValue([couponRecord()]);
    repo.countCoupons.mockResolvedValue(21);

    const result = await service.listCoupons({
      page: 2,
      limit: 20,
      status: "inactive",
      search: "wel",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-10",
    });

    expect(repo.listCoupons.mock.calls[0]).toEqual([
      {
        isActive: false,
        code: { contains: "WEL" },
        createdAt: {
          gte: new Date("2026-12-01T00:00:00.000Z"),
          lt: new Date("2026-12-11T00:00:00.000Z"),
        },
      },
      20,
      20,
    ]);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 21,
      totalPages: 2,
    });
  });
});

describe("getCoupon", () => {
  it("returns 400 for a malformed id", async () => {
    await expect(service.getCoupon("nope")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns 404 when missing", async () => {
    repo.findCouponById.mockResolvedValue(null);

    await expect(service.getCoupon(COUPON_ID)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("returns the coupon with numbers and usage count", async () => {
    repo.findCouponById.mockResolvedValue(
      couponRecord({ minimumOrderAmount: "50.00", _count: { usages: 3 } }),
    );

    const result = await service.getCoupon(COUPON_ID);

    expect(result).toMatchObject({
      discountValue: 10,
      minimumOrderAmount: 50,
      usageCount: 3,
    });
  });
});

describe("updateCoupon", () => {
  it("returns 400 when no fields are sent", async () => {
    await expect(
      service.updateCoupon(COUPON_ID, {}, ACTOR),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repo.findCouponById).not.toHaveBeenCalled();
  });

  it("returns 404 when the coupon does not exist", async () => {
    repo.findCouponById.mockResolvedValue(null);

    await expect(
      service.updateCoupon(COUPON_ID, { description: "x" }, ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("blocks changing the value of a used coupon with 409", async () => {
    repo.findCouponById.mockResolvedValue(
      couponRecord({ _count: { usages: 2 } }),
    );

    await expect(
      service.updateCoupon(COUPON_ID, { discountValue: 20 }, ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.updateCoupon).not.toHaveBeenCalled();
  });

  it("allows other fields and an unchanged locked value on a used coupon", async () => {
    repo.findCouponById.mockResolvedValue(
      couponRecord({ _count: { usages: 2 } }),
    );
    repo.updateCoupon.mockResolvedValue(couponRecord({ description: "New" }));

    await service.updateCoupon(
      COUPON_ID,
      { description: " New ", discountValue: 10 },
      ACTOR,
    );

    const [id, data, audit] = repo.updateCoupon.mock.calls[0] ?? [];
    expect(id).toBe(COUPON_ID);
    expect(data).toEqual({ description: "New", discountValue: 10 });
    expect(audit).toMatchObject({
      action: "UPDATE",
      entityType: "coupon",
      oldValues: { description: null, discountValue: 10 },
      newValues: { description: "New", discountValue: 10 },
    });
  });

  it("validates the merged rules when the type changes", async () => {
    repo.findCouponById.mockResolvedValue(
      couponRecord({ discountType: "fixed", discountValue: "150.00" }),
    );

    await expect(
      service.updateCoupon(COUPON_ID, { discountType: "percentage" }, ACTOR),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("uppercases a new code on an unused coupon", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.updateCoupon.mockResolvedValue(couponRecord({ code: "NEW10" }));

    await service.updateCoupon(COUPON_ID, { code: " new10 " }, ACTOR);

    expect(repo.updateCoupon.mock.calls[0]?.[1]).toEqual({ code: "NEW10" });
  });

  it("returns 409 for a duplicate code", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.updateCoupon.mockRejectedValue({ code: "P2002" });

    await expect(
      service.updateCoupon(COUPON_ID, { code: "TAKEN" }, ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("updateStatus", () => {
  it("returns 404 when missing", async () => {
    repo.findCouponById.mockResolvedValue(null);

    await expect(
      service.updateStatus(COUPON_ID, false, ACTOR),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 409 when the status is unchanged", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());

    await expect(
      service.updateStatus(COUPON_ID, true, ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.setActive).not.toHaveBeenCalled();
  });

  it("returns 409 when the status changed concurrently", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.setActive.mockResolvedValue(false);

    await expect(
      service.updateStatus(COUPON_ID, false, ACTOR),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("deactivates and audits", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.setActive.mockResolvedValue(true);

    const result = await service.updateStatus(COUPON_ID, false, ACTOR);

    expect(result).toEqual({ id: COUPON_ID, isActive: false });
    const [id, from, to, audit] = repo.setActive.mock.calls[0] ?? [];
    expect([id, from, to]).toEqual([COUPON_ID, true, false]);
    expect(audit).toMatchObject({
      action: "STATUS_CHANGE",
      oldValues: { isActive: true },
      newValues: { isActive: false },
    });
  });
});

describe("deleteCoupon", () => {
  it("returns 404 when missing", async () => {
    repo.findCouponById.mockResolvedValue(null);

    await expect(service.deleteCoupon(COUPON_ID, ACTOR)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("returns 409 when the coupon has usages", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.deleteCoupon.mockResolvedValue("in_use");

    await expect(service.deleteCoupon(COUPON_ID, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("returns 409 when a foreign key blocks the delete", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.deleteCoupon.mockRejectedValue({ code: "P2003" });

    await expect(service.deleteCoupon(COUPON_ID, ACTOR)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("returns 404 when it was deleted concurrently", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.deleteCoupon.mockResolvedValue("missing");

    await expect(service.deleteCoupon(COUPON_ID, ACTOR)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("deletes and audits with the old values", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.deleteCoupon.mockResolvedValue("deleted");

    const result = await service.deleteCoupon(COUPON_ID, ACTOR);

    expect(result).toEqual({ id: COUPON_ID });
    expect(repo.deleteCoupon.mock.calls[0]?.[1]).toMatchObject({
      action: "DELETE",
      entityType: "coupon",
      entityId: COUPON_ID,
      oldValues: { code: "WELCOME10" },
    });
  });
});

describe("getUsages", () => {
  it("returns 404 when the coupon is missing", async () => {
    repo.findCouponById.mockResolvedValue(null);

    await expect(
      service.getUsages(COUPON_ID, { page: 1, limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns paginated usages with numeric amounts", async () => {
    repo.findCouponById.mockResolvedValue(couponRecord());
    repo.listUsages.mockResolvedValue([
      {
        id: "usage-1",
        patientId: PATIENT,
        patient: { id: PATIENT, firstName: "Jane", lastName: "Doe", email: "j@x.com" },
        orderId: "order-1",
        order: { id: "order-1", orderNumber: "ORD-20261216-ABC" },
        discountAmount: "12.50",
        usedAt: new Date(),
      },
    ]);
    repo.countUsages.mockResolvedValue(1);

    const result = await service.getUsages(COUPON_ID, { page: 1, limit: 20 });

    expect(result.items[0]).toMatchObject({
      discountAmount: 12.5,
      order: { orderNumber: "ORD-20261216-ABC" },
    });
    expect(result.pagination.total).toBe(1);
  });
});

describe("validateCouponForPatient", () => {
  const check = (amount = 200) =>
    service.validateCouponForPatient(PATIENT, " welcome10 ", amount);

  it("looks the code up trimmed and uppercase", async () => {
    repo.findCouponByCode.mockResolvedValue(null);

    await check();

    expect(repo.findCouponByCode).toHaveBeenCalledWith("WELCOME10");
  });

  it("reports an unknown code", async () => {
    repo.findCouponByCode.mockResolvedValue(null);

    const result = await check();

    expect(result).toMatchObject({ valid: false, reason: "not_found", coupon: null });
  });

  it.each([
    ["inactive", { isActive: false }],
    ["not_started", { startsAt: daysFromNow(2) }],
    ["expired", { expiresAt: daysFromNow(-1) }],
    ["usage_limit_reached", { usageLimit: 5, _count: { usages: 5 } }],
  ])("reports %s", async (reason, overrides) => {
    repo.findCouponByCode.mockResolvedValue(couponRecord(overrides));

    const result = await check();

    expect(result).toMatchObject({ valid: false, reason });
  });

  it("reports the per patient limit", async () => {
    repo.findCouponByCode.mockResolvedValue(couponRecord({ perPatientLimit: 1 }));
    repo.countPatientUsages.mockResolvedValue(1);

    const result = await check();

    expect(result).toMatchObject({ valid: false, reason: "per_patient_limit_reached" });
  });

  it("reports an order below the minimum", async () => {
    repo.findCouponByCode.mockResolvedValue(
      couponRecord({ minimumOrderAmount: "300.00" }),
    );

    const result = await check(200);

    expect(result).toMatchObject({
      valid: false,
      reason: "minimum_order_not_met",
      discountAmount: 0,
    });
  });

  it("computes a percentage discount", async () => {
    repo.findCouponByCode.mockResolvedValue(couponRecord());

    const result = await check(200);

    expect(result).toMatchObject({
      valid: true,
      discountAmount: 20,
      finalAmount: 180,
      coupon: { code: "WELCOME10" },
    });
    expect(result.coupon).not.toHaveProperty("usageLimit");
  });

  it("caps a percentage discount at the maximum", async () => {
    repo.findCouponByCode.mockResolvedValue(
      couponRecord({ maximumDiscount: "15.00" }),
    );

    const result = await check(200);

    expect(result).toMatchObject({ valid: true, discountAmount: 15, finalAmount: 185 });
  });

  it("never discounts more than the order amount", async () => {
    repo.findCouponByCode.mockResolvedValue(
      couponRecord({ discountType: "fixed", discountValue: "50.00" }),
    );

    const result = await check(30);

    expect(result).toMatchObject({ valid: true, discountAmount: 30, finalAmount: 0 });
  });
});

describe("listAvailable", () => {
  it("excludes exhausted and per patient limited coupons", async () => {
    repo.listAvailableCandidates.mockResolvedValue([
      couponRecord({ id: COUPON_ID }),
      couponRecord({ id: OTHER_ID, usageLimit: 1, _count: { usages: 1 } }),
      couponRecord({ id: THIRD_ID, perPatientLimit: 1 }),
    ]);
    repo.countPatientUsagesByCoupon.mockResolvedValue([
      { couponId: THIRD_ID, _count: { _all: 1 } },
    ]);

    const result = await service.listAvailable(PATIENT, { page: 1, limit: 20 });

    expect(result.items.map((item) => item.id)).toEqual([COUPON_ID]);
    expect(result.pagination.total).toBe(1);
  });

  it("paginates the available list", async () => {
    repo.listAvailableCandidates.mockResolvedValue([
      couponRecord({ id: COUPON_ID }),
      couponRecord({ id: OTHER_ID }),
      couponRecord({ id: THIRD_ID }),
    ]);
    repo.countPatientUsagesByCoupon.mockResolvedValue([]);

    const result = await service.listAvailable(PATIENT, { page: 2, limit: 2 });

    expect(result.items).toHaveLength(1);
    expect(result.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });
});