export const DISCOUNT_TYPES = ["percentage", "fixed"] as const;
export const COUPON_STATUS_FILTERS = ["active", "inactive", "expired"] as const;

export type DiscountTypeValue = (typeof DISCOUNT_TYPES)[number];

export type CouponInvalidReason =
  | "not_found"
  | "inactive"
  | "not_started"
  | "expired"
  | "usage_limit_reached"
  | "per_patient_limit_reached"
  | "minimum_order_not_met";

export const COUPON_CODE_PATTERN = /^[A-Z0-9_-]{3,50}$/;
export const DESCRIPTION_MAX_LENGTH = 500;
export const MAX_AMOUNT = 99_999_999.99;
export const MAX_INT = 2_147_483_647;
export const MAX_AVAILABLE_CANDIDATES = 500;

export interface CreateCouponRequest {
  code: string;
  description?: string | null | undefined;
  discountType: DiscountTypeValue;
  discountValue: number;
  minimumOrderAmount?: number | null | undefined;
  maximumDiscount?: number | null | undefined;
  usageLimit?: number | null | undefined;
  perPatientLimit?: number | null | undefined;
  startsAt?: Date | null | undefined;
  expiresAt?: Date | null | undefined;
  isActive?: boolean | undefined;
}

export interface UpdateCouponRequest {
  code?: string | undefined;
  description?: string | null | undefined;
  discountType?: DiscountTypeValue | undefined;
  discountValue?: number | undefined;
  minimumOrderAmount?: number | null | undefined;
  maximumDiscount?: number | null | undefined;
  usageLimit?: number | null | undefined;
  perPatientLimit?: number | null | undefined;
  startsAt?: Date | null | undefined;
  expiresAt?: Date | null | undefined;
}

export interface UpdateCouponStatusRequest {
  isActive: boolean;
}

export interface ValidateCouponRequest {
  code: string;
  orderAmount: number;
}

export interface PageQuery {
  page: number;
  limit: number;
}

export interface CouponListQuery extends PageQuery {
  status?: string | undefined;
  search?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface NewCouponData {
  id: string;
  code: string;
  description: string | null;
  discountType: DiscountTypeValue;
  discountValue: number;
  minimumOrderAmount: number | null;
  maximumDiscount: number | null;
  usageLimit: number | null;
  perPatientLimit: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  isActive: boolean;
}