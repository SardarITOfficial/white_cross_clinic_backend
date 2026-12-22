import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";

export type ScheduleSlot = Omit<
  Prisma.DoctorScheduleCreateManyInput,
  "doctorId" | "createdAt"
>;

const scheduleSelect = {
  id: true,
  day: true,
  shift: true,
  from: true,
  to: true,
} satisfies Prisma.DoctorScheduleSelect;

export const listByDoctor = (doctorId: string) =>
  db.doctorSchedule.findMany({
    where: { doctorId },
    select: scheduleSelect,
    orderBy: [{ day: "asc" }, { from: "asc" }],
  });

export const replaceForDoctor = (doctorId: string, slots: ScheduleSlot[]) =>
  db.$transaction(async (tx) => {
    const existing = await tx.doctorSchedule.findMany({
      where: { doctorId },
      select: { id: true },
    });
    const ownIds = new Set(existing.map((row) => row.id));

    await tx.doctorSchedule.deleteMany({ where: { doctorId } });
    await tx.doctorSchedule.createMany({
      data: slots.map(({ id, ...slot }) => ({
        ...slot,
        ...(id && ownIds.has(id) ? { id } : {}),
        doctorId,
      })),
    });
  });