// Scheduled monitoring: deadline reminders, expiry of missed applications, and discovery runs.
import { eq } from "drizzle-orm";
import { db } from "./db";
import { applications, scholarships, users } from "./db/schema";
import { daysUntil, formatDate } from "./format";
import { notify } from "./notifications";
import { isPreSubmission } from "./applications/compute";
import { addEvent } from "./applications/service";
import { getProfile } from "./profile";
import { evaluateEligibility } from "./scholarships/eligibility";
import { expireClosedScholarships, runDiscovery } from "./discovery/engine";

const THRESHOLDS = [1, 3, 7, 14];

export async function runDeadlineChecks() {
  await expireClosedScholarships();
  const all = await db.select().from(scholarships);
  const byId = new Map(all.map((s) => [s.id, s]));
  const apps = await db.select().from(applications);
  let sent = 0;
  for (const a of apps) {
    const s = byId.get(a.scholarshipId);
    if (!s || !isPreSubmission(a.status)) continue;
    const d = daysUntil(s.deadline);
    if (d === null) continue;
    if (d < 0) {
      await db.update(applications).set({ status: "expired", updatedAt: new Date() }).where(eq(applications.id, a.id));
      await addEvent(a.id, "system", "status", "המועד האחרון עבר והבקשה לא הוגשה", a.status, "expired");
      await notify({ userId: a.userId, priority: "normal", type: "expired", title: `המועד להגשה עבר: ${s.name}`, link: `/applications/${a.id}`, dedupeKey: `expired:${a.id}` });
      continue;
    }
    const t = THRESHOLDS.find((x) => d <= x);
    if (t === undefined) continue;
    const critical = d <= 7;
    const missingNote = a.missing.length ? `\nחסרים ${a.missing.length} פריטים: ${a.missing.map((m) => m.labelHe).join(", ")}` : "\nהבקשה מוכנה — נותר רק לאשר ולהגיש.";
    const r = await notify({
      userId: a.userId,
      priority: critical ? "critical" : "important",
      type: "deadline",
      title: `${d === 0 ? "היום" : `עוד ${d} ימים`} — מועד אחרון למלגה: ${s.name}`,
      body: `המועד האחרון: ${formatDate(s.deadline)}.${missingNote}`,
      link: `/applications/${a.id}`,
      dedupeKey: `deadline:${a.id}:${t}`,
    });
    if (r) sent++;
  }
  // Applications waiting for a submission period to open: a week before, and on the day it opens.
  for (const a of apps) {
    const s = byId.get(a.scholarshipId);
    if (!s || !isPreSubmission(a.status) || !s.opensAt) continue;
    const o = daysUntil(s.opensAt);
    if (o === null || o > 7 || o < -14) continue;
    if (o <= 0 && s.status === "upcoming") {
      await db.update(scholarships).set({ status: "open", updatedAt: new Date() }).where(eq(scholarships.id, s.id));
      s.status = "open";
    }
    const opened = o <= 0;
    const r = await notify({
      userId: a.userId,
      priority: opened ? "critical" : "important",
      type: "deadline",
      title: opened ? `ההגשה נפתחה: ${s.name}` : `עוד ${o} ימים נפתחת ההגשה: ${s.name}`,
      body: `${opened ? "אפשר להגיש עכשיו" : `ההגשה נפתחת ב-${formatDate(s.opensAt)}`}${s.automationSupport === "auto" ? "." : ". ההגשה נעשית באתר הרשמי של המלגה — פרטי הבקשה מוכנים בעמוד הבקשה."}`,
      link: `/applications/${a.id}`,
      dedupeKey: `opens:${a.id}:${s.opensAt}:${opened ? "open" : "soon"}`,
    });
    if (r) sent++;
  }
  // Matching scholarships the user hasn't started yet, closing within a week.
  const allUsers = await db.select({ id: users.id }).from(users);
  for (const u of allUsers) {
    const started = new Set(apps.filter((a) => a.userId === u.id).map((a) => a.scholarshipId));
    const profile = await getProfile(u.id);
    for (const s of all) {
      if (started.has(s.id) || s.status === "closed") continue;
      const d = daysUntil(s.deadline);
      if (d === null || d < 0 || d > 7) continue;
      const e = evaluateEligibility(s.criteria, profile);
      if (e.score < 60 || e.hasBlockingUnmet) continue;
      const r = await notify({
        userId: u.id,
        priority: "critical",
        type: "deadline",
        title: `מלגה מתאימה נסגרת בעוד ${d} ימים: ${s.name}`,
        body: `ציון התאמה משוער ${e.score}/100. טרם התחלת בקשה.`,
        link: `/scholarships/${s.id}`,
        dedupeKey: `deadline-unstarted:${s.id}:${u.id}`,
      });
      if (r) sent++;
    }
  }
  return { sent };
}

export async function runAllJobs(trigger: "scheduled" | "manual" = "scheduled") {
  const discovery = await runDiscovery(trigger);
  const deadlines = await runDeadlineChecks();
  return { discovery, deadlines };
}
