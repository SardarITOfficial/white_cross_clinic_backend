import AppError from "../../shared/utils/AppError.js";

export const toAmountView = <T extends { amount: { toString(): string } }>(
  row: T,
) => ({ ...row, amount: Number(row.amount.toString()) });

export const assertStatus = (
  status: string | undefined,
  allowed: readonly string[],
): void => {
  if (status && !allowed.includes(status)) {
    throw new AppError("Invalid status", 400);
  }
};

export const toPage = <T>(
  items: T[],
  page: number,
  limit: number,
  total: number,
) => ({
  items,
  pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
});
