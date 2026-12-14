import type { Prisma } from "../../../generated/prisma/client.js";

export interface AuditActor {
  staffId: string;
  ipAddress?: string | undefined;
}

export interface AuditDetails {
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: Prisma.InputJsonObject;
  newValues?: Prisma.InputJsonObject;
}

export const buildAuditEntry = (
  actor: AuditActor,
  details: AuditDetails,
): Prisma.AuditLogUncheckedCreateInput => ({
  staffId: actor.staffId,
  action: details.action,
  entityType: details.entityType,
  entityId: details.entityId,
  ...(details.oldValues ? { oldValues: details.oldValues } : {}),
  ...(details.newValues ? { newValues: details.newValues } : {}),
  ipAddress: actor.ipAddress ? actor.ipAddress.slice(0, 50) : null,
});

export const toAuditValues = (
  source: Record<string, unknown>,
  keys: readonly string[],
): Prisma.InputJsonObject =>
  Object.fromEntries(
    keys.map((key) => {
      const value = source[key];
      return [key, value instanceof Date ? value.toISOString() : (value ?? null)];
    }),
  ) as Prisma.InputJsonObject;