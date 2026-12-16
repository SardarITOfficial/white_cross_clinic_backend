import crypto from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
  stripUndefined,
} from "../../shared/utils/serviceHelpers.js";
import {
  buildAuditEntry,
  toAuditValues,
  type AuditActor,
} from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import * as couponRepository from "./couponRepository.js";
import { COUPON_STATUS_FILTERS } from "./couponTypes.js";
import type {
  CouponInvalidReason,
  CouponListQuery,
  CreateCouponRequest,
  DiscountTypeValue,
  PageQuery,
  UpdateCouponRequest,
} from "./couponTypes.js";

type CouponRecord = Awaited<
  ReturnType<typeof couponRepository.listCoupons>
>[number];
type UsageRecord = Awaited<
  ReturnType<typeof couponRepository.listUsages>
>[number];
type CouponView = ReturnType<typeof toCouponView>;
type Money = { toString(): string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const AUDIT_KEYS = [
  "code",
  "description",
  "discountType",
  "discountValue",
  "minimumOrderAmount",
  "maximumDiscount",
  "usageLimit",
  "perPatientLimit",
  "startsAt",
  "expiresAt",
  "isActive",
] as const;

const UPDATABLE_FIELDS = [
  "code",
  "description",
  "discountType",
  "discountValue",
  "minimumOrderAmount",
  "maximumDiscount",
  "usageLimit",
  "perPatientLimit",
  "startsAt",
  "expiresAt",
] as const;

const REASON_MESSAGES: Record<CouponInvalidReason, string> = {
  not_found: "Coupon code not found",
  inactive: "Coupon is not active",
  not_started: "Coupon is not valid yet",
  expired: "Coupon has expired",
  usage_limit_reached: "Coupon usage limit has been reached",
  per_patient_limit_reached: "You have already used this coupon the maximum number of times",
  minimum_order_not_met: "Order amount is below the minimum required for this coupon",
};

const errorCode = (error: unknown): string | undefined =>
  typeof error === "object" && error !== null
    ? (error as { code?: string }).code
    : undefined;

const toNumber = (value: Money): number => Number(value.toString());
const toNullableNumber = (value: Money | null): number | null =>
  value === null ? null : toNumber(value);
const toCents = (value: number): number => Math.round(value * 100);
const fromCents = (cents: number): number => cents / 100;

const toPagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

const parseDateOnly = (value: string): Date => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !DATE_PATTERN.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(`Invalid date: ${value}`, 400);
  }
  return date;
};

const toCouponView = (record: CouponRecord) => ({
  id: record.id,
  code: record.code,
  description: record.description,
  discountType: record.discountType,
  discountValue: toNumber(record.discountValue),
  minimumOrderAmount: toNullableNumber(record.minimumOrderAmount),
  maximumDiscount: toNullableNumber(record.maximumDiscount),
  usageLimit: record.usageLimit,
  perPatientLimit: record.perPatientLimit,
  startsAt: record.startsAt,
  expiresAt: record.expiresAt,
  isActive: record.isActive,
  usageCount: record._count.usages,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

/** What a patient may see: no limits or internal flags. */
const toPublicCouponView = (view: CouponView) => ({
  id: view.id,
  code: view.code,
  description: view.description,
  discountType: view.discountType,
  discountValue: view.discountValue,
  minimumOrderAmount: view.minimumOrderAmount,
  maximumDiscount: view.maximumDiscount,
  startsAt: view.startsAt,
  expiresAt: view.expiresAt,
});

const toUsageView = (record: UsageRecord) => ({
  id: record.id,
  patientId: record.patientId,
  patient: record.patient,
  orderId: record.orderId,
  order: record.order,
  discountAmount: toNumber(record.discountAmount),
  usedAt: record.usedAt,
});

const assertRules = (coupon: {
  discountType: DiscountTypeValue;
  discountValue: number;
  startsAt: Date | null;
  expiresAt: Date | null;
}): void => {
  if (coupon.discountType === "percentage" && coupon.discountValue > 100) {
    throw new AppError("Percentage discount cannot exceed 100", 400);
  }
  if (coupon.startsAt && coupon.expiresAt && coupon.expiresAt <= coupon.startsAt) {
    throw new AppError("expiresAt must be after startsAt", 400);
  }
};

const computeDiscountCents = (
  coupon: Pick<CouponView, "discountType" | "discountValue" | "maximumDiscount">,
  orderCents: number,
): number => {
  const raw =
    coupon.discountType === "percentage"
      ? Math.round((orderCents * coupon.discountValue) / 100)
      : toCents(coupon.discountValue);
  const capped =
    coupon.maximumDiscount === null
      ? raw
      : Math.min(raw, toCents(coupon.maximumDiscount));
  return Math.min(capped, orderCents);
};

const findIneligibleReason = (
  coupon: CouponRecord,
  now: Date,
  patientUsed: number,
): CouponInvalidReason | null => {
  if (!coupon.isActive) return "inactive";
  if (coupon.startsAt && coupon.startsAt > now) return "not_started";
  if (coupon.expiresAt && coupon.expiresAt <= now) return "expired";
  if (coupon.usageLimit !== null && coupon._count.usages >= coupon.usageLimit) {
    return "usage_limit_reached";
  }
  if (coupon.perPatientLimit !== null && patientUsed >= coupon.perPatientLimit) {
    return "per_patient_limit_reached";
  }
  return null;
};

const buildListFilters = (query: CouponListQuery): Prisma.CouponWhereInput => {
  const where: Prisma.CouponWhereInput = {};

  if (query.status) {
    if (!(COUPON_STATUS_FILTERS as readonly string[]).includes(query.status)) {
      throw new AppError("Invalid status filter", 400);
    }
    if (query.status === "active") where.isActive = true;
    if (query.status === "inactive") where.isActive = false;
    if (query.status === "expired") where.expiresAt = { lt: new Date() };
  }
  if (query.search) {
    where.code = { contains: query.search.toUpperCase() };
  }

  const from = query.dateFrom ? parseDateOnly(query.dateFrom) : undefined;
  const to = query.dateTo ? parseDateOnly(query.dateTo) : undefined;
  if (from && to && from > to) {
    throw new AppError("dateFrom must not be after dateTo", 400);
  }
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lt: new Date(to.getTime() + DAY_MS) } : {}),
    };
  }
  return where;
};

const loadCoupon = async (id: string): Promise<CouponRecord> => {
  assertUuid(id);
  const coupon = await couponRepository.findCouponById(id);
  if (!coupon) {
    throw new AppError("Coupon not found", 404);
  }
  return coupon;
};

export const createCoupon = async (
  data: CreateCouponRequest,
  actor: AuditActor,
) => {
  const fields = {
    code: data.code.trim().toUpperCase(),
    description: data.description?.trim() || null,
    discountType: data.discountType,
    discountValue: data.discountValue,
    minimumOrderAmount: data.minimumOrderAmount ?? null,
    maximumDiscount: data.maximumDiscount ?? null,
    usageLimit: data.usageLimit ?? null,
    perPatientLimit: data.perPatientLimit ?? null,
    startsAt: data.startsAt ?? null,
    expiresAt: data.expiresAt ?? null,
  };
  assertRules(fields);

  const id = crypto.randomUUID();
  const isActive = data.isActive ?? true;
  const audit = buildAuditEntry(actor, {
    action: "CREATE",
    entityType: "coupon",
    entityId: id,
    newValues: toAuditValues({ ...fields, isActive }, AUDIT_KEYS),
  });

  try {
    const record = await couponRepository.createCoupon(
      { id, ...fields, isActive },
      audit,
    );
    return toCouponView(record);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Coupon code already exists", 409);
    }
    throw error;
  }
};

export const listCoupons = async (query: CouponListQuery) => {
  const where = buildListFilters(query);
  const skip = (query.page - 1) * query.limit;
  const [records, total] = await Promise.all([
    couponRepository.listCoupons(where, skip, query.limit),
    couponRepository.countCoupons(where),
  ]);
  return {
    items: records.map(toCouponView),
    pagination: toPagination(query.page, query.limit, total),
  };
};

export const getCoupon = async (id: string) =>
  toCouponView(await loadCoupon(id));

export const updateCoupon = async (
  id: string,
  data: UpdateCouponRequest,
  actor: AuditActor,
) => {
  assertUuid(id);
  const changes: UpdateCouponRequest = { ...stripUndefined(data) };
  if (Object.keys(changes).length === 0) {
    throw new AppError("No fields to update", 400);
  }
  if (typeof changes.code === "string") {
    changes.code = changes.code.trim().toUpperCase();
  }
  if (typeof changes.description === "string") {
    changes.description = changes.description.trim() || null;
  }

  const record = await loadCoupon(id);
  const existing = toCouponView(record);

  const lockedChanged =
    (changes.code !== undefined && changes.code !== existing.code) ||
    (changes.discountType !== undefined &&
      changes.discountType !== existing.discountType) ||
    (changes.discountValue !== undefined &&
      toCents(changes.discountValue) !== toCents(existing.discountValue));
  if (existing.usageCount > 0 && lockedChanged) {
    throw new AppError(
      "Code and discount type and value cannot be changed once the coupon has been used",
      409,
    );
  }

  assertRules({
    discountType: changes.discountType ?? existing.discountType,
    discountValue: changes.discountValue ?? existing.discountValue,
    startsAt:
      changes.startsAt !== undefined ? changes.startsAt : existing.startsAt,
    expiresAt:
      changes.expiresAt !== undefined ? changes.expiresAt : existing.expiresAt,
  });

  const updateData: Record<string, unknown> = {};
  for (const key of UPDATABLE_FIELDS) {
    const value = changes[key];
    if (value !== undefined) updateData[key] = value;
  }
  const changedKeys = Object.keys(updateData);

  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "coupon",
    entityId: id,
    oldValues: toAuditValues(existing, changedKeys),
    newValues: toAuditValues(updateData, changedKeys),
  });

  try {
    const updated = await couponRepository.updateCoupon(
      id,
      updateData as Prisma.CouponUpdateInput,
      audit,
    );
    return toCouponView(updated);
  } catch (error) {
    if (isDuplicateError(error)) {
      throw new AppError("Coupon code already exists", 409);
    }
    if (errorCode(error) === "P2025") {
      throw new AppError("Coupon not found", 404);
    }
    throw error;
  }
};

export const updateStatus = async (
  id: string,
  isActive: boolean,
  actor: AuditActor,
) => {
  const record = await loadCoupon(id);
  if (record.isActive === isActive) {
    throw new AppError(
      `Coupon is already ${isActive ? "active" : "inactive"}`,
      409,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "coupon",
    entityId: id,
    oldValues: { isActive: record.isActive },
    newValues: { isActive },
  });
  const changed = await couponRepository.setActive(
    id,
    record.isActive,
    isActive,
    audit,
  );
  if (!changed) {
    throw new AppError("Coupon status changed, please retry", 409);
  }
  return { id, isActive };
};

export const deleteCoupon = async (id: string, actor: AuditActor) => {
  const existing = toCouponView(await loadCoupon(id));

  const audit = buildAuditEntry(actor, {
    action: "DELETE",
    entityType: "coupon",
    entityId: id,
    oldValues: toAuditValues(existing, AUDIT_KEYS),
  });

  const inUse = () =>
    new AppError(
      "A coupon with usages cannot be deleted. Deactivate it instead",
      409,
    );
  try {
    const result = await couponRepository.deleteCoupon(id, audit);
    if (result === "in_use") throw inUse();
    if (result === "missing") throw new AppError("Coupon not found", 404);
  } catch (error) {
    if (errorCode(error) === "P2003") throw inUse();
    throw error;
  }
  return { id };
};

export const getUsages = async (id: string, query: PageQuery) => {
  await loadCoupon(id);
  const skip = (query.page - 1) * query.limit;
  const [records, total] = await Promise.all([
    couponRepository.listUsages(id, skip, query.limit),
    couponRepository.countUsages(id),
  ]);
  return {
    items: records.map(toUsageView),
    pagination: toPagination(query.page, query.limit, total),
  };
};

/**
 * Checks whether a patient can use a coupon for an order amount.
 * Exported so checkout can reuse the same rules later. It does not record a
 * usage, so redemption must re-check the limits inside its own transaction.
 */
export const validateCouponForPatient = async (
  patientId: string,
  code: string,
  orderAmount: number,
) => {
  const invalid = (reason: CouponInvalidReason) => ({
    valid: false as const,
    reason,
    message: REASON_MESSAGES[reason],
    discountAmount: 0,
    finalAmount: orderAmount,
    coupon: null,
  });

  const record = await couponRepository.findCouponByCode(
    code.trim().toUpperCase(),
  );
  if (!record) return invalid("not_found");

  const patientUsed = await couponRepository.countPatientUsages(
    record.id,
    patientId,
  );
  const reason = findIneligibleReason(record, new Date(), patientUsed);
  if (reason) return invalid(reason);

  const view = toCouponView(record);
  const orderCents = toCents(orderAmount);
  if (
    view.minimumOrderAmount !== null &&
    orderCents < toCents(view.minimumOrderAmount)
  ) {
    return invalid("minimum_order_not_met");
  }

  const discountCents = computeDiscountCents(view, orderCents);
  return {
    valid: true as const,
    reason: null,
    message: "Coupon is valid",
    discountAmount: fromCents(discountCents),
    finalAmount: fromCents(orderCents - discountCents),
    coupon: toPublicCouponView(view),
  };
};

export const listAvailable = async (patientId: string, query: PageQuery) => {
  const candidates = await couponRepository.listAvailableCandidates(new Date());
  const used = await couponRepository.countPatientUsagesByCoupon(
    candidates.map((coupon) => coupon.id),
    patientId,
  );
  const usedMap = new Map(used.map((row) => [row.couponId, row._count._all]));

  const now = new Date();
  const available = candidates.filter(
    (coupon) =>
      findIneligibleReason(coupon, now, usedMap.get(coupon.id) ?? 0) === null,
  );

  const skip = (query.page - 1) * query.limit;
  return {
    items: available
      .slice(skip, skip + query.limit)
      .map((coupon) => toPublicCouponView(toCouponView(coupon))),
    pagination: toPagination(query.page, query.limit, available.length),
  };
};