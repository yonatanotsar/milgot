import { db } from "./db";
import { auditLogs } from "./db/schema";

export async function audit(
  userId: string | null,
  action: string,
  entity?: string,
  entityId?: string,
  details?: Record<string, unknown>,
) {
  try {
    await db.insert(auditLogs).values({ userId, action, entity, entityId, details });
  } catch (err) {
    console.error("[audit] failed to write audit log", err);
  }
}
