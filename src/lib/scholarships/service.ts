import { eq } from "drizzle-orm";
import { db } from "../db";
import { applications, scholarships } from "../db/schema";
import { prepareApplication } from "../applications/service";
import { isPreSubmission } from "../applications/compute";

/** Opens the official application page, maps its fields to the profile, and records whether automation is possible. */
export async function analyzeScholarshipForm(scholarshipId: string) {
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, scholarshipId) });
  if (!s) throw new Error("המלגה לא נמצאה");
  if (!s.applicationUrl) throw new Error("לא הוגדרה כתובת להגשת בקשה למלגה זו");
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
  return a;
}
