import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applicationEvents, applications, documents, notifications } from "@/lib/db/schema";
import { getProfile } from "@/lib/profile";
import { audit } from "@/lib/audit";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
  const apps = await db.select().from(applications).where(eq(applications.userId, user.id));
  const events = apps.length ? await db.select().from(applicationEvents).where(inArray(applicationEvents.applicationId, apps.map((a) => a.id))) : [];
  const docs = await db
    .select({ id: documents.id, type: documents.type, fileName: documents.fileName, status: documents.status, createdAt: documents.createdAt })
    .from(documents)
    .where(eq(documents.userId, user.id));
  const notes = await db.select().from(notifications).where(eq(notifications.userId, user.id));
  await audit(user.id, "data.export");
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), email: user.email, profile: await getProfile(user.id), applications: apps, events, documents: docs, notifications: notes }, null, 2);
  return new NextResponse(body, {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="milgot-export.json"', "Cache-Control": "no-store" },
  });
}
