import AppError from "../../shared/utils/AppError.js";
import { assertUuid } from "../../shared/utils/serviceHelpers.js";
import { buildAuditEntry, type AuditActor } from "../../shared/utils/audit.js";
import * as appointmentRepository from "./appointmentRepository.js";
import type {
  AppointmentStatusTarget,
  AppointmentStatusValue,
} from "./appointmentTypes.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_TRANSITIONS: Record<
  AppointmentStatusValue,
  readonly AppointmentStatusValue[]
> = {
  scheduled: ["waiting", "in_consultation", "cancelled"],
  waiting: ["in_consultation", "cancelled"],
  in_consultation: ["consulted"],
  consulted: [],
  cancelled: [],
};

const parseDateOnly = (value: unknown): Date => {
  const text = typeof value === "string" ? value : "";
  const date = new Date(`${text}T00:00:00.000Z`);
  if (
    !DATE_PATTERN.test(text) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== text
  ) {
    throw new AppError("date must be a valid YYYY-MM-DD value", 400);
  }
  return date;
};

export const listDoctorAppointments = async (
  doctorId: string,
  date: unknown,
) => {
  const records = await appointmentRepository.listByDoctorAndDate(
    doctorId,
    date === undefined ? undefined : parseDateOnly(date),
  );

  const countOf = (status: AppointmentStatusValue) =>
    records.filter((record) => record.status === status).length;

  return {
    items: records.map((record) => ({
      id: record.id,
      date: record.appointmentDate.toISOString().slice(0, 10),
      time: record.appointmentTime.toISOString().slice(11, 16),
      type: record.type,
      reason: record.reason,
      status: record.status,
      patient: record.patient,
    })),
    summary: {
      total: records.length - countOf("cancelled"),
      waiting: countOf("waiting"),
      consulted: countOf("consulted"),
    },
  };
};

export const updateStatus = async (
  id: string,
  status: AppointmentStatusTarget,
  actor: AuditActor,
) => {
  assertUuid(id);
  const header = await appointmentRepository.findAppointmentHeader(id);
  if (!header || header.doctorId !== actor.staffId) {
    throw new AppError("Appointment not found", 404);
  }
  if (!STATUS_TRANSITIONS[header.status].includes(status)) {
    throw new AppError(
      `Cannot change appointment status from ${header.status} to ${status}`,
      409,
    );
  }

  const audit = buildAuditEntry(actor, {
    action: "STATUS_CHANGE",
    entityType: "appointment",
    entityId: id,
    oldValues: { status: header.status },
    newValues: { status },
  });
  const changed = await appointmentRepository.transitionStatus(
    id,
    header.status,
    status,
    audit,
  );
  if (!changed) {
    throw new AppError("Appointment status changed, please retry", 409);
  }
  return { id, status };
};
