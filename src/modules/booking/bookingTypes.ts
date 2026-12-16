export const BOOKING_TYPES = ["clinic", "home_collection"] as const;
export const BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "rejected",
] as const;

export type BookingTypeValue = (typeof BOOKING_TYPES)[number];
export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];
export type BookingStatusTarget = Exclude<BookingStatusValue, "pending">;

export const MAX_BOOKING_ITEMS = 20;
export const MAX_BOOKING_ITEM_QUANTITY = 10;
export const BOOKING_NOTES_MAX_LENGTH = 1000;

export interface BookingItemInput {
  medicalTestId?: string | undefined;
  packageId?: string | undefined;
  quantity?: number | undefined;
}

export interface CreateBookingRequest {
  bookingDate: string;
  bookingTime: string;
  bookingType: BookingTypeValue;
  notes?: string | null | undefined;
  items: BookingItemInput[];
}

export interface UpdateBookingStatusRequest {
  status: BookingStatusTarget;
}

export interface UpdateBookingNotesRequest {
  notes: string | null;
}

export interface BookingListQuery {
  page: number;
  limit: number;
  status?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface BookingStatisticsQuery {
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface NewBookingItemData {
  medicalTestId: string | null;
  packageId: string | null;
  itemName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface NewBookingData {
  bookingNumber: string;
  patientId: string;
  bookingDate: Date;
  bookingTime: Date;
  bookingType: BookingTypeValue;
  notes: string | null;
  totalAmount: number;
  items: NewBookingItemData[];
}