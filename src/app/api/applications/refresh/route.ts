import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applications } from "@/lib/db/schema";
import { refreshOpenApplications } from "@/lib/applications/service";
import { PRE_SUBMISSION } from "@/lib/applications/compute";
import { userFromUploadToken } from "@/lib/upload-tokens";
import { audit } from "@/lib/audit";

/**
 * Re-checks the user's open applications against the current profile and documents (autofill + missing items).
 * Never submits anything. Allowed with a session or an upload code, since it only recomputes and returns counts.
 */
export async function POST(req: Request) {
  const user = (await currentUser()) ?? (await userFromUploadToken(req.headers.get("authorization")));
  if (!user) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
  await refreshOpenApplications(user.id, { allowAutoSubmit: false });
  const open = await db
    .select({ status: applications.status, completion: applications.completion })
    .from(applications)
    .where(and(eq(applications.userId, user.id), inArray(applications.status, PRE_SUBMISSION)));
  await audit(user.id, "applications.refresh");
  return NextResponse.json({ ok: true, open });
}
