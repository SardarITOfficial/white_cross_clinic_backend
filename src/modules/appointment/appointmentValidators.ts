import * as yup from "yup";
import { APPOINTMENT_STATUS_TARGETS } from "./appointmentTypes.js";

export const updateAppointmentStatusSchema = yup.object({
  status: yup
    .string()
    .oneOf([...APPOINTMENT_STATUS_TARGETS], "Invalid status")
    .required("Status is required"),
});