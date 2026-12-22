import AppError from "../../shared/utils/AppError.js";
import { assertUuid } from "../../shared/utils/serviceHelpers.js";
import { buildAuditEntry, type AuditActor } from "../../shared/utils/audit.js";
import * as repository from "./doctorPatientRepository.js";

const toAge = (dateOfBirth: Date | null | undefined): number | null => {
  if (!dateOfBirth) return null;
  const today = new Date();
  const age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    today.toISOString().slice(5, 10) < dateOfBirth.toISOString().slice(5, 10);
  return beforeBirthday ? age - 1 : age;
};

export const listPatients = async (doctorId: string) => {
  const patients = await repository.listPatients(doctorId);
  return patients.map((patient) => ({
    id: patient.id,
    name: `${patient.firstName} ${patient.lastName}`,
    age: toAge(patient.profile?.dateOfBirth),
    lastVisit:
      patient.appointments[0]?.appointmentDate.toISOString().slice(0, 10) ??
      null,
    condition: patient.records[0]?.condition ?? null,
    notes: patient.records[0]?.notes ?? null,
  }));
};

export const updateRecord = async (
  patientId: string,
  data: { condition?: string | null; notes?: string | null },
  actor: AuditActor,
) => {
  assertUuid(patientId);
  const link = await repository.findDoctorPatient(actor.staffId, patientId);
  if (!link) {
    throw new AppError("Patient not found", 404);
  }

  const next = {
    condition: data.condition?.trim() || null,
    notes: data.notes?.trim() || null,
  };
  const audit = buildAuditEntry(actor, {
    action: "UPDATE",
    entityType: "patient_record",
    entityId: patientId,
    newValues: { condition: next.condition },
  });
  return repository.saveRecord(actor.staffId, patientId, next, audit);
};