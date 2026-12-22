import env from "../../config/env.js";
import AppError from "../../shared/utils/AppError.js";

const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga",
  "pyg", "rwf", "vnd", "vuv", "xaf", "xof", "xpf",
]);

const THREE_DECIMAL = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);

export const getCurrency = (): string => {
  if (!/^[a-z]{3}$/.test(env.stripeCurrency)) {
    throw new AppError("Payments are not configured", 503);
  }
  return env.stripeCurrency;
};

export const toMinorUnits = (amount: number, currency: string): number => {
  const code = currency.toLowerCase();
  const factor = ZERO_DECIMAL.has(code)
    ? 1
    : THREE_DECIMAL.has(code)
      ? 1000
      : 100;
  return Math.round(amount * factor);
};