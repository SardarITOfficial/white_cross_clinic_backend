import * as scheduleRepository from "./scheduleRepository.js";
import type { ScheduleSlot } from "./scheduleRepository.js";

export type ScheduleInput = Omit<ScheduleSlot, "id"> & { _id?: string };

export const getSchedule = (doctorId: string) =>
  scheduleRepository.listByDoctor(doctorId);

export const saveSchedule = async (
  doctorId: string,
  available: ScheduleInput[],
) => {
  await scheduleRepository.replaceForDoctor(
    doctorId,
    available.map(({ _id, day, shift, from, to }) => ({
      ...(_id ? { id: _id } : {}),
      day,
      shift,
      from,
      to,
    })),
  );
  return scheduleRepository.listByDoctor(doctorId);
};