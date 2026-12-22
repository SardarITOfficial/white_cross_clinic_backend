import crypto from "node:crypto";
import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
} from "../../shared/utils/serviceHelpers.js";
import {
  buildAuditEntry,
  toAuditValues,
  type AuditActor,
} from "../../shared/utils/audit.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as bookingRepository from "./bookingRepository.js";
import { BOOKING_STATUSES } from "./bookingTypes.js";
import type {
  BookingItemInput,
  BookingListQuery,
  BookingStatisticsQuery,
  BookingStatusTarget,
  BookingStatusValue,
  CreateBookingRequest,
  NewBookingData,
  NewBookingItemData,
} from "./bookingTypes.js";

type BookingDetailRecord = NonNullable<
  Awaited<ReturnType<typeof bookingRepository.findBookingById>>
>;
type BookingSummaryRecord = Awaited<
  ReturnType<typeof bookingRepository.listBookings>
>[number];
type BookingItemRecord = BookingDetailRecord["items"][number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NUMBER_ATTEMPTS = 3;

const STATUS_TRANSITIONS: Record<BookingStatusValue, readonly BookingStatusValue[]> = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  rejected: [],
};

const toNumber = (value: { toString(): string }): number =>
  Number(value.toString());

const toCents = (value: { toString(): string }): number =>
  Math.round(toNumber(value) * 100);

const fromCents = (cents: number): number => cents / 100;

const isBookingStatus = (value: string): value is BookingStatusValue =>
  (BOOKING_STATUSES as readonly string[]).includes(value);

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

const generateNumber = (prefix: string): string => {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${day}-${suffix}`;
};

const toItemView = (item: BookingItemRecord) => ({
  id: item.id,
  itemType: item.medicalTestId ? ("test" as const) : ("package" as const),
  itemId: item.medicalTestId ?? item.packageId,
  itemName: item.itemName,
  unitPrice: toNumber(item.unitPrice),
  quantity: item.quantity,
  subtotal: toNumber(item.subtotal),
});

const toBookingSummary = (record: BookingSummaryRecord) => ({
  id: record.id,
  bookingNumber: record.bookingNumber,
  patientId: record.patientId,
  patient: record.patient,
  bookingDate: record.bookingDate.toISOString().slice(0, 10),
  bookingTime: record.bookingTime.toISOString().slice(11, 16),
  bookingType: record.bookingType,
  status: record.status,
  notes: record.notes,
  totalAmount: toNumber(record.totalAmount),
  approvedById: record.approvedById,
  approvedAt: record.approvedAt,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const toBookingDetail = (record: BookingDetailRecord) => ({
  ...toBookingSummary(record),
  items: record.items.map(toItemView),
});

const buildFilters = (query: {
  status?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}): Prisma.BookingWhereInput => {
  const where: Prisma.BookingWhereInput = {};

  if (query.status) {
    if (!isBookingStatus(query.status)) {
      throw new AppError("Invalid status filter", 400);
    }
    where.status = query.status;
  }

  const range: { gte?: Date; lte?: Date } = {};
  if (query.dateFrom) range.gte = parseDateOnly(query.dateFrom);
  if (query.dateTo) range.lte = parseDateOnly(query.dateTo);
  if (range.gte && range.lte && range.gte > range.lte) {
    throw new AppError("dateFrom must not be after dateTo", 400);
  }
  if (range.gte || range.lte) {
    where.bookingDate = range;
  }
  return where;
};

const paginate = async (
  where: Prisma.BookingWhereInput,
  page: number,
  limit: number,
) => {
  const skip = (page - 1) * limit;
  const [records, total] = await Promise.all([
    bookingRepository.listBookings(where, skip, limit),
    bookingRepository.countBookings(where),
  ]);
  return {
    items: records.map(toBookingSummary),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const ensureViewable = <T extends { patientId: string }>(
  user: AuthenticatedUser,
  booking: T | null,
): T => {
  if (!booking || (user.kind === "patient" && booking.patientId !== user.id)) {
    throw new AppError("Booking not found", 404);
  }
  return booking;
};

const resolveItems = async (
  items: BookingItemInput[],
): Promise<NewBookingItemData[]> => {
  const testIds = items.flatMap((item) =>
    item.medicalTestId ? [item.medicalTestId] : [],
  );
  const packageIds = items.flatMap((item) =>
    item.packageId ? [item.packageId] : [],
  );
  if (new Set([...testIds, ...packageIds]).size !== items.length) {
    throw new AppError("Duplicate items are not allowed", 400);
  }

  const [tests, packages] = await Promise.all([
    bookingRepository.findAvailableTests(testIds),
    bookingRepository.findAvailablePackages(packageIds),
  ]);
  const testMap = new Map(tests.map((test) => [test.id, test]));
  const packageMap = new Map(packages.map((pkg) => [pkg.id, pkg]));

  return items.map((item) => {
    const source = item.medicalTestId
      ? testMap.get(item.medicalTestId)
      : packageMap.get(item.packageId as string);
    if (!source) {
      throw new AppError(
        "One or more items were not found or are unavailable",
        404,
      );
    }
    const quantity = item.quantity ?? 1;
    const unitCents = toCents(source.price);
    return {
      medicalTestId: item.medicalTestId ?? null,
      packageId: item.packageId ?? null,
      itemName: source.name,
      unitPrice: fromCents(unitCents),
      quantity,
      subtotal: fromCents(unitCents * quantity),
    };
  });
};

const createWithUniqueNumber = async (
  data: Omit<NewBookingData, "bookingNumber">,
  attemptsLeft = MAX_NUMBER_ATTEMPTS,
): Promise<BookingDetailRecord> => {
  try {
    return await bookingRepository.createBooking({
      ...data,
      bookingNumber: generateNumber("BK"),
    });
  } catch (error) {
    if (attemptsLeft > 1 && isDuplicateError(error)) {
      return createWithUniqueNumber(data, attemptsLeft - 1);
    }
    throw error;
  }
};

export const createBooking = async (
  patientId: string,
  data: CreateBookingRequest,
) => {
  const bookingDate = parseDateOnly(data.bookingDate);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (bookingDate < today) {
    throw new AppError("Booking date cannot be in the past", 400);
  }
  const bookingTime = new Date(`1970-01-01T${data.bookingTime}:00.000Z`);

  const items = await resolveItems(data.items);
  const totalCents = items.reduce(
    (sum, item) => sum + Math.round(item.subtotal * 100),
    0,
  );

  const record = await createWithUniqueNumber({
    patientId,
    bookingDate,
    bookingTime,
    bookingType: data.bookingType,
    notes: data.notes?.trim() || null,
    totalAmount: fromCents(totalCents),
    items,
  });
  return toBookingDetail(record);
};

export const listMyBookings = async (
  patientId: string,
  query: BookingListQuery,
) => paginate({ ...buildFilters(query), patientId }, query.page, query.limit);

export const listAllBookings = async (query: BookingListQuery) =>
  paginate(buildFilters(query), query.page, query.limit);
export const getBooking = async (user: AuthenticatedUser, id: string) => {
  assertUuid(id);
  const booking = ensureViewable(
    user,
    await bookingRepository.findBookingById(id),
  );
  return toBookingDetail(booking);
};

export const getBookingItems = async (user: AuthenticatedUser, id: string) => {
  assertUuid(id);
  ensureViewable(user, await bookingRepository.findBookingHeader(id));
  const items = await bookingRepository.listBookingItems(id);
  return items.map(toItemView);
};

export const cancelOwnBooking = async (patientId: string, id: string) => {
  assertUuid(id);
  const header = await bookingRepository.findBookingHeader(id);
  if (!header || header.patientId !== patientId) {
    throw new AppError("Booking not found", 404);
  }
  if (!STATUS_TRANSITIONS[header.status].includes("cancelled")) {
    throw new AppError(
      `A ${header.status} booking cannot be cancelled`,
      409,
    );
  }

  const changed = await bookingRepository.transitionStatus(id, header.status, {
    status: "cancelled",
  });
  if (!changed) {
    throw new AppError("Booking status changed, please retry", 409);
  }
  return { id, status: "cancelled" as const };
};

export const updateStatus = async (
  id: string,
  status: BookingStatusTarget,
  actor: AuditActor,
) => {
  assertUuid(id);
  const header = await bookingRepository.findBookingHeader(id);
  if (!header) {
    throw new AppError("Booking not found", 404);
  }
  if (!STATUS_TRANSITIONS[header.status].includes(status)) {
    throw new AppError(
      `Cannot change booking status from ${header.status} to ${status}`,
      409,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "booking",
    entityId: id,
    oldValues: { status: header.status },
    newValues: { status },
  });
  const changed = await bookingRepository.transitionStatus(
    id,
    header.status,
    status === "confirmed"
      ? { status, approvedById: actor.staffId, approvedAt: new Date() }
      : { status },
    audit,
  );
  if (!changed) {
    throw new AppError("Booking status changed, please retry", 409);
  }
  return { id, status };
};

export const updateNotes = async (
  id: string,
  notes: string | null,
  actor: AuditActor,
) => {
  assertUuid(id);
  const header = await bookingRepository.findBookingHeader(id);
  if (!header) {
    throw new AppError("Booking not found", 404);
  }

  const nextNotes = notes?.trim() || null;
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "booking",
    entityId: id,
    oldValues: toAuditValues({ notes: header.notes }, ["notes"]),
    newValues: toAuditValues({ notes: nextNotes }, ["notes"]),
  });
  return bookingRepository.setBookingNotes(id, nextNotes, audit);
};

export const getStatistics = async (
  user: AuthenticatedUser,
  query: BookingStatisticsQuery,
) => {
  const rows = await bookingRepository.groupByStatus(buildFilters(query));

  const byStatus = Object.fromEntries(
    BOOKING_STATUSES.map((status) => [status, 0]),
  ) as Record<BookingStatusValue, number>;
  let total = 0;
  let valueCents = 0;

  for (const row of rows) {
    byStatus[row.status] = row._count._all;
    total += row._count._all;
    if ((row.status === "confirmed" || row.status === "completed") && row._sum.totalAmount) {
      valueCents += toCents(row._sum.totalAmount);
    }
  }

  const isAdmin = user.roles.includes("admin");
  return {
    total,
    byStatus,
    ...(isAdmin ? { totalValue: fromCents(valueCents) } : {}),
  };
};