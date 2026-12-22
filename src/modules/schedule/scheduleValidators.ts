import * as yup from "yup";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
] as const;
const SHIFTS = ["morning", "evening"] as const;

const slotSchema = yup
  .object({
    _id: yup.string().uuid("Invalid schedule id"),
    day: yup.string().oneOf([...DAYS]).required("Day is required"),
    shift: yup.string().oneOf([...SHIFTS]).required("Shift is required"),
    from: yup.string().matches(TIME_PATTERN, "Invalid start time").required(),
    to: yup.string().matches(TIME_PATTERN, "Invalid end time").required(),
  })
  .test(
    "end-after-start",
    "End time must be after start time",
    (slot) => Boolean(slot?.from && slot?.to && slot.from < slot.to),
  );

export const saveScheduleSchema = yup.object({
  available: yup.array().of(slotSchema).max(50).required("Schedule is required"),
});