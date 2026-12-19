import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applications } from "@/lib/db/schema";
import { refreshOpenApplications } from "@/lib/applications/service";
import { PRE_SUBMISSION } from "@/lib/applications/compute";
import { userFromUploadToken } from "@/lib/upload-tokens";
import { audit } from "@/lib/audit";
import { autoOpenMatches } from "@/lib/applications/auto-open";

/**
 * Re-checks the user's open applications against the current profile and documents (autofill + missing items).
 * Also opens applications for new matches if the user turned that on. Never submits anything. Allowed with a session or an upload code, since it only recomputes and returns counts.
 */
export async function POST(req: Request) {
  const user = (await currentUser()) ?? (await userFromUploadToken(req.headers.get("authorization")));
  if (!user) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
  await refreshOpenApplications(user.id, { allowAutoSubmit: false });
  const opened = await autoOpenMatches(user.id, { allowAutoSubmit: false }).catch((e) => (console.error(e), []));
  const open = await db
    .select({ status: applications.status, completion: applications.completion })
    .from(applications)
    .where(and(eq(applications.userId, user.id), inArray(applications.status, PRE_SUBMISSION)));
  await audit(user.id, "applications.refresh");
  return NextResponse.json({ ok: true, open, opened: opened.map((m) => m.name) });
}
