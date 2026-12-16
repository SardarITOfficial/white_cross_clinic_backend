import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  MAX_AVAILABLE_CANDIDATES,
  type NewCouponData,
} from "./couponTypes.js";

const couponSelect = {
  id: true,
  code: true,
  description: true,
  discountType: true,
  discountValue: true,
  minimumOrderAmount: true,
  maximumDiscount: true,
  usageLimit: true,
  perPatientLimit: true,
  startsAt: true,
  expiresAt: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { usages: true } },
} satisfies Prisma.CouponSelect;

const usageSelect = {
  id: true,
  patientId: true,
  orderId: true,
  discountAmount: true,
  usedAt: true,
  patient: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  order: { select: { id: true, orderNumber: true } },
} satisfies Prisma.CouponUsageSelect;

export const createCoupon = (
  data: NewCouponData,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const coupon = await tx.coupon.create({ data, select: couponSelect });
    await tx.auditLog.create({ data: audit });
    return coupon;
  });

export const findCouponById = (id: string) =>
  db.coupon.findUnique({ where: { id }, select: couponSelect });

export const findCouponByCode = (code: string) =>
  db.coupon.findUnique({ where: { code }, select: couponSelect });

export const listCoupons = (
  where: Prisma.CouponWhereInput,
  skip: number,
  take: number,
) =>
  db.coupon.findMany({
    where,
    select: couponSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const countCoupons = (where: Prisma.CouponWhereInput) =>
  db.coupon.count({ where });

export const updateCoupon = (
  id: string,
  data: Prisma.CouponUpdateInput,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const coupon = await tx.coupon.update({
      where: { id },
      data,
      select: couponSelect,
    });
    await tx.auditLog.create({ data: audit });
    return coupon;
  });

/** Applies the change only if the coupon still has the `from` active flag. */
export const setActive = (
  id: string,
  from: boolean,
  to: boolean,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const result = await tx.coupon.updateMany({
      where: { id, isActive: from },
      data: { isActive: to },
    });
    if (result.count === 0) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });

/** Deletes a coupon that has no usages. */
export const deleteCoupon = (
  id: string,
  audit: Prisma.AuditLogUncheckedCreateInput,
): Promise<"deleted" | "in_use" | "missing"> =>
  db.$transaction(async (tx) => {
    const used = await tx.couponUsage.count({ where: { couponId: id } });
    if (used > 0) return "in_use" as const;
    const result = await tx.coupon.deleteMany({ where: { id } });
    if (result.count === 0) return "missing" as const;
    await tx.auditLog.create({ data: audit });
    return "deleted" as const;
  });

export const countUsages = (couponId: string) =>
  db.couponUsage.count({ where: { couponId } });

export const listUsages = (couponId: string, skip: number, take: number) =>
  db.couponUsage.findMany({
    where: { couponId },
    select: usageSelect,
    orderBy: [{ usedAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const countPatientUsages = (couponId: string, patientId: string) =>
  db.couponUsage.count({ where: { couponId, patientId } });

export const countPatientUsagesByCoupon = (
  couponIds: string[],
  patientId: string,
) =>
  db.couponUsage.groupBy({
    by: ["couponId"],
    where: { couponId: { in: couponIds }, patientId },
    _count: { _all: true },
  });

/** Active coupons inside their validity window. Exhaustion is checked in the service. */
export const listAvailableCandidates = (now: Date) =>
  db.coupon.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      ],
    },
    select: couponSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_AVAILABLE_CANDIDATES,
  });