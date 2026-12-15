import { eq } from "drizzle-orm";
import { db } from "../db";
import { applications, scholarships } from "../db/schema";
import { prepareApplication } from "../applications/service";
import { isPreSubmission } from "../applications/compute";
import { enqueue, queueMode } from "../automation/queue";
import { notify } from "../notifications";

/** Opens the official application page, maps its fields to the profile, and records whether automation is possible. */
export async function analyzeScholarshipForm(scholarshipId: string, requestedBy?: string) {
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, scholarshipId) });
  if (!s) throw new Error("המלגה לא נמצאה");
  if (!s.applicationUrl) throw new Error("לא הוגדרה כתובת להגשת בקשה למלגה זו");
  if (queueMode()) {
    await enqueue("analyze_form", scholarshipId, requestedBy ?? null);
    return { ok: true, queued: true as const, noteHe: "ניתוח טופס ההגשה נכנס לתור ויסתיים בדקות הקרובות. תקבל/י התראה כשהוא יסתיים." };
  }
  const { analyzeForm } = await import("../automation/browser");
  const a = await analyzeForm(s.applicationUrl);
  const update: Partial<typeof scholarships.$inferInsert> = {
    automationSupport: a.automationSupport,
    automationNote: a.noteHe,
    submitSelector: a.submitSelector,
    updatedAt: new Date(),
  };
  if (a.ok && a.fields.length) update.formFields = a.fields;
  await db.update(scholarships).set(update).where(eq(scholarships.id, scholarshipId));
  // Re-prepare open applications so the new fields are filled and missing items recalculated.
  const apps = await db.select().from(applications).where(eq(applications.scholarshipId, scholarshipId));
  for (const app of apps) {
    if (isPreSubmission(app.status)) await prepareApplication(app.userId, app.id, { allowAutoSubmit: false }).catch((e) => console.error(e));
  }
  // In the background runner the user isn't waiting on the page, so tell them when it's done.
  if (requestedBy && process.env.MILGOT_RUNNER === "1") {
    await notify({
      userId: requestedBy,
      priority: "normal",
      type: "form_analyzed",
      title: `ניתוח טופס ההגשה הסתיים: ${s.name}`,
      body: a.noteHe,
      link: `/scholarships/${scholarshipId}`,
    });
  }
  return { ...a, queued: false as const };
}
