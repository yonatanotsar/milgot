// One-time-style upload codes: a user creates one in Settings and gives it to an assistant (such as Claude),
// which can then upload documents to that user's account for one hour. The code allows nothing else:
// it cannot read documents or data, and uploaded documents still need the user's own verification.
import { randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "./db";
import { uploadTokens, users, type User } from "./db/schema";
import { sha256 } from "./crypto";

const PREFIX = "mlg_up_";
const TTL_MS = 60 * 60 * 1000;
const MAX_USES = 30;

export async function createUploadToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = PREFIX + randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db.insert(uploadTokens).values({ userId, tokenHash: sha256(token), expiresAt });
  return { token, expiresAt };
}

/** The user an upload code belongs to, if it is valid; counts the use. */
export async function userFromUploadToken(header: string | null): Promise<User | null> {
  const token = header?.match(/^Bearer\s+(mlg_up_[A-Za-z0-9_-]{20,})$/)?.[1];
  if (!token) return null;
  const [row] = await db
    .update(uploadTokens)
    .set({ uses: sql`${uploadTokens.uses} + 1` })
    .where(and(eq(uploadTokens.tokenHash, sha256(token)), gt(uploadTokens.expiresAt, new Date()), sql`${uploadTokens.uses} < ${MAX_USES}`))
    .returning();
  if (!row) return null;
  return (await db.query.users.findFirst({ where: eq(users.id, row.userId) })) ?? null;
}

export async function revokeUploadTokens(userId: string) {
  await db.delete(uploadTokens).where(eq(uploadTokens.userId, userId));
}
