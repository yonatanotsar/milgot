import { eq } from "drizzle-orm";
import { db } from "./db";
import { profiles } from "./db/schema";
import { decryptString, encryptString } from "./crypto";
import { PROFILE_FIELDS, SENSITIVE_KEYS } from "./profile-fields";

export type Profile = Record<string, string>;

export async function getProfile(userId: string): Promise<Profile> {
  const row = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId) });
  if (!row) return {};
  const sensitive = row.encryptedData ? (JSON.parse(decryptString(row.encryptedData)) as Profile) : {};
  return { ...row.data, ...sensitive };
}

export async function saveProfile(userId: string, values: Profile): Promise<void> {
  const plain: Profile = {};
  const secret: Profile = {};
  const allowed = new Set(PROFILE_FIELDS.map((f) => f.key));
  for (const [k, v] of Object.entries(values)) {
    if (!allowed.has(k)) continue;
    const val = (v ?? "").trim();
    if (!val) continue; // never store placeholders for missing information
    if (SENSITIVE_KEYS.has(k)) secret[k] = val;
    else plain[k] = val;
  }
  const encryptedData = Object.keys(secret).length ? encryptString(JSON.stringify(secret)) : null;
  await db
    .insert(profiles)
    .values({ userId, data: plain, encryptedData, updatedAt: new Date() })
    .onConflictDoUpdate({ target: profiles.userId, set: { data: plain, encryptedData, updatedAt: new Date() } });
}

export function profileCompleteness(p: Profile): { percent: number; missing: string[] } {
  const core = PROFILE_FIELDS.filter((f) => f.core);
  const missing = core.filter((f) => !p[f.key]).map((f) => f.label);
  return { percent: Math.round(((core.length - missing.length) / core.length) * 100), missing };
}

/** Copy of the profile safe to send to an AI model: sensitive identifiers removed. */
export function redactForAi(p: Profile): Profile {
  const out: Profile = {};
  for (const [k, v] of Object.entries(p)) {
    if (["idNumber", "phone", "address", "bankName", "bankBranch", "bankAccount", "dateOfBirth"].includes(k)) {
      out[k] = "[קיים בפרופיל – הוסתר]";
    } else out[k] = v;
  }
  if (p.dateOfBirth) out.age = String(ageFrom(p.dateOfBirth) ?? "");
  return out;
}

export function ageFrom(dateOfBirth: string | undefined, at = new Date()): number | null {
  if (!dateOfBirth) return null;
  const d = new Date(dateOfBirth);
  if (isNaN(d.getTime())) return null;
  let age = at.getFullYear() - d.getFullYear();
  const m = at.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < d.getDate())) age--;
  return age;
}
