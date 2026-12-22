import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  AppointmentStatusTarget,
  AppointmentStatusValue,
} from "./appointmentTypes.js";

const appointmentSelect = {
  id: true,
  appointmentDate: true,
  appointmentTime: true,
  type: true,
  reason: true,
  status: true,
  patient: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.AppointmentSelect;

export const listByDoctorAndDate = (
  doctorId: string,
  appointmentDate?: Date,
) =>
  db.appointment.findMany({
    where: { doctorId, ...(appointmentDate ? { appointmentDate } : {}) },
    select: appointmentSelect,
    orderBy: [
      { appointmentDate: "desc" },
      { appointmentTime: "asc" },
      { id: "asc" },
    ],
    take: 200,
  });

export const findAppointmentHeader = (id: string) =>
  db.appointment.findUnique({
    where: { id },
    select: { id: true, doctorId: true, status: true },
  });

export const transitionStatus = (
  id: string,
  from: AppointmentStatusValue,
  status: AppointmentStatusTarget,
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const result = await tx.appointment.updateMany({
      where: { id, status: from },
      data: { status },
    });
    if (result.count === 0) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });