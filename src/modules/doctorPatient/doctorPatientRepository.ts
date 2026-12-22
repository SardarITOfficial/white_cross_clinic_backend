import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";

export const listPatients = (doctorId: string) =>
  db.patient.findMany({
    where: {
      deletedAt: null,
      appointments: { some: { doctorId, status: { not: "cancelled" } } },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      profile: { select: { dateOfBirth: true } },
      appointments: {
        where: { doctorId, status: "consulted" },
        orderBy: { appointmentDate: "desc" },
        take: 1,
        select: { appointmentDate: true },
      },
      records: { where: { doctorId }, select: { condition: true, notes: true } },
    },
    orderBy: [{ firstName: "asc" }, { id: "asc" }],
    take: 200,
  });

export const findDoctorPatient = (doctorId: string, patientId: string) =>
  db.appointment.findFirst({
    where: {
      doctorId,
      patientId,
      status: { not: "cancelled" },
      patient: { deletedAt: null },
    },
    select: { id: true },
  });

export const saveRecord = (
  doctorId: string,
  patientId: string,
  data: { condition: string | null; notes: string | null },
  audit: Prisma.AuditLogUncheckedCreateInput,
) =>
  db.$transaction(async (tx) => {
    const record = await tx.patientRecord.upsert({
      where: { patientId_doctorId: { patientId, doctorId } },
      create: { patientId, doctorId, ...data },
      update: data,
      select: { condition: true, notes: true },
    });
    await tx.auditLog.create({ data: audit });
    return record;
  });