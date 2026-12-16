import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { PUBLIC_WHERE as PUBLIC_TEST_WHERE } from "../medicalTest/medicalTestRepository.js";
import { PUBLIC_WHERE as PUBLIC_PACKAGE_WHERE } from "../package/packageRepository.js";
import type { BookingStatusValue, NewBookingData } from "./bookingTypes.js";

const itemSelect = {
  id: true,
  medicalTestId: true,
  packageId: true,
  itemName: true,
  unitPrice: true,
  quantity: true,
  subtotal: true,
  createdAt: true,
} satisfies Prisma.BookingItemSelect;

const bookingSelect = {
  id: true,
  bookingNumber: true,
  patientId: true,
  bookingDate: true,
  bookingTime: true,
  bookingType: true,
  status: true,
  notes: true,
  totalAmount: true,
  approvedById: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
  patient: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
  },
} satisfies Prisma.BookingSelect;

const detailSelect = {
  ...bookingSelect,
  items: {
    select: itemSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.BookingSelect;

export const findBookingById = (id: string) =>
  db.booking.findUnique({ where: { id }, select: detailSelect });

export const findBookingHeader = (id: string) =>
  db.booking.findUnique({
    where: { id },
    select: { id: true, patientId: true, status: true, notes: true },
  });

export const listBookings = (
  where: Prisma.BookingWhereInput,
  skip: number,
  take: number,
) =>
  db.booking.findMany({
    where,
    select: bookingSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });

export const countBookings = (where: Prisma.BookingWhereInput) =>
  db.booking.count({ where });

export const listBookingItems = (bookingId: string) =>
  db.bookingItem.findMany({
    where: { bookingId },
    select: itemSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

export const findAvailableTests = (ids: string[]) =>
  db.medicalTest.findMany({
    where: { id: { in: ids }, ...PUBLIC_TEST_WHERE },
    select: { id: true, name: true, price: true },
  });

export const findAvailablePackages = (ids: string[]) =>
  db.package.findMany({
    where: { id: { in: ids }, ...PUBLIC_PACKAGE_WHERE },
    select: { id: true, name: true, price: true },
  });

export const createBooking = (data: NewBookingData) =>
  db.booking.create({
    data: {
      bookingNumber: data.bookingNumber,
      patientId: data.patientId,
      bookingDate: data.bookingDate,
      bookingTime: data.bookingTime,
      bookingType: data.bookingType,
      notes: data.notes,
      totalAmount: data.totalAmount,
      items: { create: data.items },
    },
    select: detailSelect,
  });

/** Applies the change only if the booking is still in the `from` status. */
export const transitionStatus = (
  id: string,
  from: BookingStatusValue,
  data: Prisma.BookingUncheckedUpdateManyInput,
  audit?: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const result = await tx.booking.updateMany({
      where: { id, status: from },
      data,
    });
    if (result.count === 0) return false;
    if (audit) {
      await tx.auditLog.create({ data: audit });
    }
    return true;
  });

export const setBookingNotes = (
  id: string,
  notes: string | null,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const booking = await tx.booking.update({
      where: { id },
      data: { notes },
      select: { id: true, notes: true },
    });
    await tx.auditLog.create({ data: audit });
    return booking;
  });

export const groupByStatus = (where: Prisma.BookingWhereInput) =>
  db.booking.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
    _sum: { totalAmount: true },
  });