export const APPOINTMENT_STATUS_TARGETS = [
  "waiting",
  "in_consultation",
  "consulted",
  "cancelled",
] as const;

export type AppointmentStatusTarget =
  (typeof APPOINTMENT_STATUS_TARGETS)[number];

export type AppointmentStatusValue = "scheduled" | AppointmentStatusTarget;