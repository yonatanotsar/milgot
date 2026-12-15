// Context for the AI assistant (profile + documents + scholarships + applications), and a rule-based
// offline assistant that works without an API key.
import { eq } from "drizzle-orm";
import { db } from "./db";
import { documents } from "./db/schema";
import { redactForAi } from "./profile";
import { getScholarshipViews } from "./scholarships/views";
import { aggregateMissing, isPreSubmission } from "./applications/compute";
import { APPLICATION_STATUS, DOCUMENT_STATUS, DOCUMENT_TYPES, VOLUNTEER_CATEGORY } from "./i18n/he";
import { deadlineLabel, formatAmountRange, formatDate } from "./format";
import { describeCriterion } from "./scholarships/eligibility";
import { normalizeTerm } from "./scholarships/synonyms";
import { profileCompleteness } from "./profile";
import type { ApplicationStatus, VolunteerCategory } from "./types";

export async function buildAssistantContext(userId: string): Promise<string> {
  const { views, profile } = await getScholarshipViews(userId, { includeClosed: false });
  const docs = await db.select().from(documents).where(eq(documents.userId, userId));
  const lines: string[] = [];
  lines.push("## פרופיל (מקור אמת; פרטים מזהים הוסתרו)");
  lines.push(JSON.stringify(redactForAi(profile), null, 1));
  lines.push("\n## מסמכים שהועלו");
  lines.push(docs.length ? docs.map((d) => `- ${DOCUMENT_TYPES[d.type] ?? d.type}: ${DOCUMENT_STATUS[d.status as keyof typeof DOCUMENT_STATUS]}`).join("\n") : "אין מסמכים");
  lines.push("\n## מלגות במאגר (ממוינות לפי עדיפות)");
  for (const v of views.slice(0, 40)) {
    const s = v.s;
    lines.push(
      `- [${s.id}] ${s.name} | ${s.organization} | ${formatAmountRange(s.amountMin, s.amountMax, s.currency, s.amountText)} | מועד אחרון: ${formatDate(s.deadline)} | ${VOLUNTEER_CATEGORY[s.volunteerCategory as VolunteerCategory]}${s.volunteerHours ? ` (${s.volunteerHours} שעות)` : ""} | התאמה ${v.eligibility.score}/100 | עדיפות ${v.priority} | בקשה: ${v.application ? APPLICATION_STATUS[v.application.status as ApplicationStatus] : "אין"}${s.isSample ? " | נתוני דוגמה" : ""}`,
    );
    lines.push(`  תנאים: ${v.eligibility.results.map((r) => `${describeCriterion(r.criterion)} → ${r.outcome}`).join("; ") || "לא פורסמו"}`);
    if (v.application?.missing.length) lines.push(`  חסר: ${v.application.missing.map((m) => m.labelHe).join(", ")}`);
  }
  return lines.join("\n");
}

function openTasks(views: Awaited<ReturnType<typeof getScholarshipViews>>["views"]) {
  const apps = views.filter((v) => v.application && isPreSubmission(v.application.status));
  return aggregateMissing(apps.map((v) => ({ id: v.application!.id, scholarshipName: v.s.name, missing: v.application!.missing })));
}

export async function offlineAssistant(userId: string, question: string): Promise<string> {
  const { views, profile } = await getScholarshipViews(userId, {});
  const q = normalizeTerm(question);
  const comp = profileCompleteness(profile);
  const footer = "\n\n(העוזר פועל במצב בסיסי ללא AI. להסברים מפורטים ולכתיבת מכתבים יש להגדיר ANTHROPIC_API_KEY.)";

  // Explain a specific scholarship mentioned by name.
  const named = views.find((v) => q.includes(normalizeTerm(v.s.name).slice(0, 18)));
  if (named) {
    const r = named.eligibility;
    const met = r.results.filter((x) => x.outcome === "met").map((x) => `✓ ${x.explanationHe}`);
    const unmet = r.results.filter((x) => x.outcome === "unmet").map((x) => `✗ ${x.explanationHe}`);
    const open = r.results.filter((x) => x.outcome === "unknown" || x.outcome === "verify").map((x) => `? ${x.explanationHe}`);
    return [
      `**${named.s.name}** — ציון התאמה משוער ${r.score}/100 (אינו מבטיח קבלה).`,
      r.summaryHe,
      met.length ? `\nתנאים שמתקיימים:\n${met.join("\n")}` : "",
      unmet.length ? `\nתנאים שלא מתקיימים:\n${unmet.join("\n")}` : "",
      open.length ? `\nדורש השלמה או אימות:\n${open.join("\n")}` : "",
      `\nהתנדבות: ${VOLUNTEER_CATEGORY[named.s.volunteerCategory as VolunteerCategory]}. מועד אחרון: ${formatDate(named.s.deadline)} (${deadlineLabel(named.s.deadline)}).`,
    ]
      .filter(Boolean)
      .join("\n") + footer;
  }

  if (/משימ|חסר|לעשות|task|todo|missing/.test(q)) {
    const tasks = openTasks(views);
    const parts = [];
    if (comp.missing.length) parts.push(`השלמת פרופיל (${comp.percent}%): ${comp.missing.join(", ")}`);
    for (const t of tasks) parts.push(`${t.labelHe} — נדרש ל-${t.applications.length} בקשות (${t.applications.map((a) => a.name).join(", ")})`);
    return (parts.length ? `המשימות הפתוחות שלך:\n${parts.map((p) => `• ${p}`).join("\n")}` : "אין משימות פתוחות כרגע. 🎉") + footer;
  }

  // Default: prioritised recommendations.
  const top = views.filter((v) => !v.eligibility.hasBlockingUnmet && v.s.status !== "closed" && (!v.application || isPreSubmission(v.application.status))).slice(0, 5);
  if (!top.length) return `לא נמצאו כרגע מלגות פתוחות שמתאימות לפרופיל שלך. כדאי להשלים את הפרופיל (${comp.percent}%) ולהפעיל סריקת מלגות.${footer}`;
  return (
    `סדר עדיפויות מומלץ (לפי התאמה, סכום, מועד אחרון, קלות הגשה ודרישת התנדבות):\n` +
    top
      .map(
        (v, i) =>
          `${i + 1}. ${v.s.name} — התאמה ${v.eligibility.score}/100, ${formatAmountRange(v.s.amountMin, v.s.amountMax, v.s.currency, v.s.amountText)}, ${deadlineLabel(v.s.deadline)}, ${VOLUNTEER_CATEGORY[v.s.volunteerCategory as VolunteerCategory]}${v.application ? ` · בקשה: ${APPLICATION_STATUS[v.application.status as ApplicationStatus]} (${v.application.completion}%)` : ""}`,
      )
      .join("\n") +
    `\n\nאפשר לשאול אותי: "מה המשימות שלי?" או לכתוב שם של מלגה כדי לקבל הסבר על ההתאמה.` +
    footer
  );
}
