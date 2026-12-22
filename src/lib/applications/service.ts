// Application lifecycle with persistence, history and notifications.
import { and, eq } from "drizzle-orm";
import { isCashAward } from "../scholarships/monetary";
import { unlink } from "node:fs/promises";
import { db } from "../db";
import { applicationEvents, applications, documents, scholarships, users, type Application, type Scholarship } from "../db/schema";
import { getProfile, redactForAi, type Profile } from "../profile";
import { evaluateEligibility } from "../scholarships/eligibility";
import { canSubmit, computeApplication, effectiveFields, eligibilityCheckItem, isPreSubmission, missingSummaryHe, nextStatus, volunteeringAcceptable, commitmentHours } from "./compute";
import type { Answer, ApplicationStatus, FormField } from "../types";
import { APPLICATION_STATUS } from "../i18n/he";
import { notify } from "../notifications";
import { aiAvailable, aiErrorMessage, draftEssay } from "../ai/claude";
import { decryptToTempFile, storeDocument } from "../documents";
import { audit } from "../audit";
import { enqueue, queueMode } from "../automation/queue";
import { createHash } from "node:crypto";

export class AppError extends Error {}

export async function addEvent(
  applicationId: string,
  actor: "system" | "user" | "ai",
  type: string,
  message: string,
  fromStatus?: string,
  toStatus?: string,
) {
  await db.insert(applicationEvents).values({ applicationId, actor, type, message, fromStatus, toStatus });
}

async function loadOwned(userId: string, appId: string): Promise<{ app: Application; s: Scholarship }> {
  const app = await db.query.applications.findFirst({ where: and(eq(applications.id, appId), eq(applications.userId, userId)) });
  if (!app) throw new AppError("הבקשה לא נמצאה");
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, app.scholarshipId) });
  if (!s) throw new AppError("המלגה לא נמצאה");
  return { app, s };
}

/**
 * The standing authorisation the user gave in Settings, as it applies to one scholarship: on, and the
 * scholarship's volunteering fits what the user agreed to. Every other check stays in canSubmit.
 */
async function standingFor(userId: string, s: Scholarship, profile?: Profile): Promise<{ submit: boolean; declaration: boolean }> {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { autoSubmitAll: true, standingDeclaration: true } });
  if (!u?.autoSubmitAll) return { submit: false, declaration: false };
  const p = profile ?? (await getProfile(userId));
  // The standing authorisation covers cash awards only; anything else needs the user's own approval.
  return { submit: volunteeringAcceptable({ ...s, volunteerHours: commitmentHours(s.description) ?? s.volunteerHours }, p) && isCashAward(s), declaration: u.standingDeclaration };
}

/** The application as the submission gate sees it: authorised by itself or by the standing authorisation. */
async function withStanding(userId: string, app: Application, s: Scholarship): Promise<{ app: Application; viaStanding: boolean }> {
  if (app.autoSubmitAuthorized) return { app, viaStanding: false };
  const st = await standingFor(userId, s);
  return st.submit ? { app: { ...app, autoSubmitAuthorized: true }, viaStanding: true } : { app, viaStanding: false };
}

/** Returns the existing application for this scholarship, or creates one. Never creates duplicates. */
export async function getOrCreateApplication(userId: string, scholarshipId: string): Promise<{ app: Application; created: boolean }> {
  const existing = await db.query.applications.findFirst({
    where: and(eq(applications.userId, userId), eq(applications.scholarshipId, scholarshipId)),
  });
  if (existing) return { app: existing, created: false };
  const [app] = await db.insert(applications).values({ userId, scholarshipId, status: "discovered" }).onConflictDoNothing().returning();
  if (!app) {
    const again = await db.query.applications.findFirst({
      where: and(eq(applications.userId, userId), eq(applications.scholarshipId, scholarshipId)),
    });
    return { app: again!, created: false };
  }
  await addEvent(app.id, "user", "created", "נפתחה בקשה חדשה", undefined, "discovered");
  await audit(userId, "application.create", "application", app.id, { scholarshipId });
  return { app, created: true };
}

/** Template draft built strictly from profile facts; unknown parts are marked for completion. */
export function templateDraft(field: FormField, p: Profile, s: Pick<Scholarship, "name">): string {
  const gap = (what: string) => `[להשלמה: ${what}]`;
  const parts: string[] = [];
  parts.push(
    `שמי ${p.fullName ?? gap("שם מלא")}, ואני ${p.degree ? "סטודנט/ית" : gap("סוג התואר")} ל${p.fieldOfStudy ?? gap("תחום הלימודים")} ב${p.institution ?? gap("מוסד הלימודים")}${p.academicYear ? `, בשנה ${p.academicYear} ללימודיי` : ""}.`,
  );
  if (p.goals) parts.push(`המטרות שלי: ${p.goals}`);
  else parts.push(gap("המטרות האקדמיות והמקצועיות שלך"));
  if (p.achievements) parts.push(`בין הישגיי: ${p.achievements}`);
  if (p.volunteerExperience) parts.push(`ניסיון ההתנדבות שלי: ${p.volunteerExperience}`);
  if (p.communityInvolvement) parts.push(`מעורבות קהילתית: ${p.communityInvolvement}`);
  if (p.serviceDetails) parts.push(`במהלך השירות: ${p.serviceDetails}`);
  if (p.financialBackground) parts.push(`רקע אישי וכלכלי: ${p.financialBackground}`);
  parts.push(`מלגת "${s.name}" תסייע לי ${gap(`כיצד המלגה תסייע לך — בהתייחס לשאלה: ${field.question ?? field.labelHe}`)}.`);
  return parts.join("\n\n");
}

async function generateDraft(field: FormField, p: Profile, s: Scholarship): Promise<{ text: string; by: "ai" | "system"; note?: string }> {
  if (aiAvailable()) {
    try {
      const text = await draftEssay({
        question: field.question ?? field.labelHe,
        maxWords: field.maxWords,
        scholarshipName: s.name,
        scholarshipDescription: s.description,
        profile: redactForAi(p),
      });
      if (text) return { text, by: "ai" };
    } catch (err) {
      return { text: templateDraft(field, p, s), by: "system", note: aiErrorMessage(err) };
    }
  }
  return { text: templateDraft(field, p, s), by: "system" };
}

/**
 * Prepare an application: autofill from the profile and verified documents, draft open answers,
 * detect missing information, update status, notify, and auto-submit only if explicitly authorised and complete.
 */
export async function prepareApplication(userId: string, appId: string, opts: { generateDrafts?: boolean; allowAutoSubmit?: boolean } = {}) {
  const { app, s } = await loadOwned(userId, appId);
  if (!isPreSubmission(app.status)) return app;
  const profile = await getProfile(userId);
  const docs = await db.select().from(documents).where(eq(documents.userId, userId));
  const answers: Record<string, Answer> = { ...app.answers };
  const standing = await standingFor(userId, s, profile);
  const copts = { standingDeclaration: standing.submit && standing.declaration };

  let computed = computeApplication(app.id, s, profile, docs, answers, copts);
  if (opts.generateDrafts !== false && computed.essaysNeedingDraft.length) {
    for (const f of computed.essaysNeedingDraft) {
      const d = await generateDraft(f, profile, s);
      answers[f.key] = { value: d.text, source: "draft", verified: false, approved: false, updatedAt: new Date().toISOString() };
      await addEvent(app.id, d.by === "ai" ? "ai" : "system", "draft", `נוצרה טיוטה לשאלה "${f.labelHe}"${d.note ? ` (תבנית בסיסית: ${d.note})` : ""} — ממתינה לאישורך`);
    }
    computed = computeApplication(app.id, s, profile, docs, answers, copts);
  }

  const elig = evaluateEligibility(s.criteria, profile);
  // Conditions the app could not check itself have to be confirmed by the user; until then the application is not ready.
  const eligCheck = eligibilityCheckItem(app.id, elig.results, app.eligibilityConfirmedHash);
  if (eligCheck.item) computed.missing.unshift(eligCheck.item);
  const status = nextStatus(app.status, { missing: computed.missing, eligibilityScore: elig.score, blocking: elig.hasBlockingUnmet, deadline: s.deadline });
  const [updated] = await db
    .update(applications)
    .set({
      answers: computed.answers,
      missing: computed.missing,
      completion: computed.completion,
      eligibilityScore: elig.score,
      status,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, app.id))
    .returning();

  if (status !== app.status) {
    await addEvent(app.id, "system", "status", `הסטטוס עודכן: ${APPLICATION_STATUS[status]}`, app.status, status);
  }
  await addEvent(app.id, "system", "prepare", `הבקשה עודכנה: ${computed.completion}% הושלמו, ${computed.missing.length} פריטים חסרים`);

  if (computed.missing.length) {
    const hash = computed.missing.map((m) => m.key).sort().join("|");
    await notify({
      userId,
      priority: "important",
      type: "missing_info",
      title: `חסר מידע לבקשה: ${s.name}`,
      body: missingSummaryHe(s.name, computed.completion, computed.missing),
      link: `/applications/${app.id}`,
      dedupeKey: `missing:${app.id}:${hash}`,
    });
  } else if (status === "awaiting_approval") {
    await notify({
      userId,
      priority: "important",
      type: "awaiting_approval",
      title: `בקשה מוכנה וממתינה לאישורך: ${s.name}`,
      body: "כל המידע והמסמכים מולאו ואומתו. נא לעבור על הבקשה ולאשר את ההגשה.",
      link: `/applications/${app.id}`,
      dedupeKey: `ready:${app.id}`,
    });
    // After an unclear attempt (it may have gone through) only the user submits again, so nothing is sent twice.
    if (opts.allowAutoSubmit !== false && !updated.lastError && (updated.autoSubmitAuthorized || standing.submit) && s.automationSupport === "auto") {
      try {
        return await submitApplication(userId, app.id, "auto");
      } catch (err) {
        // Failure is already recorded in history and notifications; the prepared application stays saved.
        if (!(err instanceof AppError)) console.error("[auto-submit]", err);
        return (await db.query.applications.findFirst({ where: eq(applications.id, app.id) }))!;
      }
    }
  }
  return updated;
}

export async function updateAnswer(userId: string, appId: string, fieldKey: string, value: string) {
  const { app, s } = await loadOwned(userId, appId);
  if (!isPreSubmission(app.status)) throw new AppError("לא ניתן לערוך בקשה שכבר הוגשה");
  const field = effectiveFields(s).find((f) => f.key === fieldKey);
  if (!field) throw new AppError("שדה לא קיים");
  const answers = { ...app.answers };
  answers[fieldKey] = { value: value.trim(), source: "user", verified: true, approved: true, updatedAt: new Date().toISOString() };
  await db.update(applications).set({ answers, updatedAt: new Date() }).where(eq(applications.id, appId));
  await addEvent(appId, "user", "answer", `עודכנה התשובה לשדה "${field.labelHe}"`);
  return prepareApplication(userId, appId, { generateDrafts: false });
}

export async function approveDraft(userId: string, appId: string, fieldKey: string, editedValue?: string) {
  const { app } = await loadOwned(userId, appId);
  const a = app.answers[fieldKey];
  if (!a) throw new AppError("אין טיוטה לאישור");
  const value = (editedValue ?? a.value).trim();
  if (/\[להשלמה:/.test(value)) throw new AppError("הטיוטה עדיין כוללת חלקים לסימון [להשלמה]. יש להשלים אותם לפני האישור.");
  const answers = { ...app.answers, [fieldKey]: { ...a, value, approved: true, verified: true, updatedAt: new Date().toISOString() } };
  await db.update(applications).set({ answers, updatedAt: new Date() }).where(eq(applications.id, appId));
  await addEvent(appId, "user", "draft_approved", "אישרתי את נוסח הטיוטה");
  return prepareApplication(userId, appId, { generateDrafts: false });
}

export async function regenerateDraft(userId: string, appId: string, fieldKey: string) {
  const { app } = await loadOwned(userId, appId);
  const answers = { ...app.answers };
  delete answers[fieldKey];
  await db.update(applications).set({ answers }).where(eq(applications.id, appId));
  return prepareApplication(userId, appId, { generateDrafts: true, allowAutoSubmit: false });
}

export async function setAutoSubmit(userId: string, appId: string, authorized: boolean) {
  await loadOwned(userId, appId);
  await db.update(applications).set({ autoSubmitAuthorized: authorized, updatedAt: new Date() }).where(eq(applications.id, appId));
  await addEvent(appId, "user", "authorization", authorized ? "אישרתי הגשה אוטומטית לבקשה זו כאשר היא מלאה ומאומתת" : "ביטלתי את האישור להגשה אוטומטית");
  await audit(userId, authorized ? "application.autosubmit.grant" : "application.autosubmit.revoke", "application", appId);
  if (authorized) return prepareApplication(userId, appId, { generateDrafts: false });
}

async function transition(app: Application, to: ApplicationStatus, actor: "system" | "user", message: string, extra: Partial<Application> = {}) {
  await db.update(applications).set({ status: to, updatedAt: new Date(), ...extra }).where(eq(applications.id, app.id));
  await addEvent(app.id, actor, "status", message, app.status, to);
}

/** Submits an application through the official form. `approval` = explicit click or standing auto authorisation. */
export async function submitApplication(userId: string, appId: string, approval: "user_click" | "auto") {
  const loaded = await loadOwned(userId, appId);
  const s = loaded.s;
  const app = approval === "auto" ? (await withStanding(userId, loaded.app, s)).app : loaded.app;
  const check = canSubmit(app, s, approval);
  if (!check.ok) {
    await addEvent(app.id, "system", "submit_blocked", `ההגשה נחסמה: ${check.reasons.join(" ")}`);
    throw new AppError(check.reasons.join(" "));
  }
  if (approval === "user_click") {
    await db.update(applications).set({ approvedAt: new Date() }).where(eq(applications.id, app.id));
    await addEvent(app.id, "user", "approved", "אישרתי את הבקשה להגשה");
  }
  if (s.automationSupport !== "auto" || !s.applicationUrl || !s.submitSelector) {
    await addEvent(app.id, "system", "manual_required", "האתר אינו תומך בהגשה אוטומטית — הוכנו הנחיות להגשה ידנית מודרכת");
    return { ...app, status: app.status, manual: true as const };
  }
  if (queueMode()) {
    // The browser runs in the background runner. The answers are fingerprinted now, so that anything
    // changed after this approval cancels the submission instead of sending unapproved content.
    const queued = await enqueue("submit", app.id, userId, { approval, answersHash: answersHash(app.answers) });
    if (queued) await addEvent(app.id, "system", "submit_queued", "ההגשה נכנסה לתור ותתבצע אוטומטית בדקות הקרובות. תישלח התראה בסיום.");
    return { ...app, queued: true as const };
  }
  return executeSubmission(userId, appId, approval);
}

/** Stable fingerprint of the answers that were approved for submission. */
export function answersHash(answers: Record<string, Answer>) {
  const norm = Object.keys(answers)
    .sort()
    .map((k) => [k, answers[k].value, answers[k].documentId ?? null, !!answers[k].approved, !!answers[k].verified]);
  return createHash("sha256").update(JSON.stringify(norm)).digest("hex");
}

/**
 * Performs the browser submission. Re-checks the submission gate at execution time, and (for queued jobs)
 * refuses if the application changed after it was approved.
 */
export async function executeSubmission(userId: string, appId: string, approval: "user_click" | "auto", expectedHash?: string) {
  const loaded = await loadOwned(userId, appId);
  const s = loaded.s;
  const { app, viaStanding } = approval === "auto" ? await withStanding(userId, loaded.app, s) : { app: loaded.app, viaStanding: false };
  const check = canSubmit(app, s, approval);
  if (expectedHash && answersHash(app.answers) !== expectedHash) {
    check.ok = false;
    check.reasons.push("הבקשה השתנתה אחרי שאישרת אותה. יש לעבור עליה ולאשר את ההגשה מחדש.");
  }
  if (!check.ok) {
    await addEvent(app.id, "system", "submit_blocked", `ההגשה נחסמה: ${check.reasons.join(" ")}`);
    if (expectedHash) {
      await notify({ userId, priority: "critical", type: "application_error", title: `ההגשה לא בוצעה: ${s.name}`, body: check.reasons.join(" "), link: `/applications/${app.id}` });
    }
    throw new AppError(check.reasons.join(" "));
  }
  if (!s.applicationUrl || !s.submitSelector) throw new AppError("לא הוגדר טופס הגשה אוטומטי למלגה זו");

  const fields = effectiveFields(s);
  const values: Record<string, string> = {};
  const files: Record<string, string> = {};
  const temp: string[] = [];
  try {
    for (const f of fields) {
      const a = app.answers[f.key];
      if (!a) continue;
      if (f.type === "file" && a.documentId) {
        const p = await decryptToTempFile(userId, a.documentId);
        if (p) {
          files[f.key] = p;
          temp.push(p);
        }
      } else values[f.key] = a.value;
    }
    const { submitForm } = await import("../automation/browser");
    const result = await submitForm({ url: s.applicationUrl, fields, values, files, submitSelector: s.submitSelector, successText: s.successText });
    if (result.screenshot) {
      await storeDocument(userId, {
        type: "other",
        fileName: `אישור-הגשה-${s.name.slice(0, 40)}.png`,
        mimeType: "image/png",
        data: result.screenshot,
        notes: `צילום מסך שנשמר בעת ההגשה של ${s.name}`,
      }).catch(() => undefined);
    }
    if (!result.ok) {
      await db.update(applications).set({ lastError: result.messageHe }).where(eq(applications.id, app.id));
      await addEvent(app.id, "system", "submit_error", `שגיאה בהגשה: ${result.messageHe}`);
      await notify({ userId, priority: "critical", type: "application_error", title: `שגיאה בהגשת הבקשה: ${s.name}`, body: result.messageHe, link: `/applications/${app.id}` });
      throw new AppError(result.messageHe);
    }
    await transition(app, "submitted", "system", `הבקשה הוגשה אוטומטית${approval === "auto" ? (viaStanding ? " (על סמך האישור הכללי שנתת בהגדרות)" : " (על סמך אישורך המוקדם)") : " לאחר אישורך"}`, {
      submittedAt: new Date(),
      submissionMethod: approval === "auto" ? "auto" : "automated_after_approval",
      submissionReference: result.reference ?? null,
      lastError: null,
    });
    await notify({
      userId,
      priority: "important",
      type: "submitted",
      title: `הבקשה הוגשה בהצלחה: ${s.name}`,
      body: `${result.messageHe}${result.reference ? ` מספר אסמכתא: ${result.reference}` : ""}`,
      link: `/applications/${app.id}`,
      dedupeKey: `submitted:${app.id}`,
    });
    await audit(userId, "application.submit", "application", app.id, { method: approval, ...(viaStanding ? { standing: true } : {}) });
    return (await db.query.applications.findFirst({ where: eq(applications.id, app.id) }))!;
  } finally {
    await Promise.all(temp.map((p) => unlink(p).catch(() => undefined)));
  }
}

export async function markSubmittedManually(userId: string, appId: string, reference: string) {
  const { app, s } = await loadOwned(userId, appId);
  if (!isPreSubmission(app.status)) throw new AppError("הבקשה כבר סומנה כמוגשת");
  await transition(app, "submitted", "user", "סימנתי שהגשתי את הבקשה ידנית באתר המלגה", {
    submittedAt: new Date(),
    submissionMethod: "manual",
    submissionReference: reference || null,
  });
  await notify({ userId, priority: "normal", type: "submitted", title: `נרשמה הגשה ידנית: ${s.name}`, link: `/applications/${appId}`, dedupeKey: `submitted:${appId}` });
}

export async function setOutcome(userId: string, appId: string, to: "under_review" | "accepted" | "rejected") {
  const { app, s } = await loadOwned(userId, appId);
  if (isPreSubmission(app.status) || app.status === "expired") throw new AppError("ניתן לעדכן תוצאה רק לבקשה שהוגשה");
  await transition(app, to, "user", `עודכן סטטוס: ${APPLICATION_STATUS[to]}`);
  if (to === "accepted" || to === "rejected") {
    await notify({
      userId,
      priority: "important",
      type: "result",
      title: to === "accepted" ? `מזל טוב! התקבלת למלגה: ${s.name}` : `עדכון תוצאה: ${s.name}`,
      body: to === "accepted" ? "עדכנו את פרטי חשבון הבנק בפרופיל אם נדרש לקבלת המלגה." : "הבקשה לא אושרה הפעם. כדאי לבדוק מלגות נוספות מתאימות.",
      link: `/applications/${appId}`,
      dedupeKey: `result:${appId}:${to}`,
    });
  }
}

/** Re-runs preparation for all open applications of a user (after profile/document changes). */
export async function refreshOpenApplications(userId: string, opts: { allowAutoSubmit?: boolean } = {}) {
  const apps = await db.select().from(applications).where(eq(applications.userId, userId));
  for (const a of apps) {
    if (isPreSubmission(a.status)) await prepareApplication(userId, a.id, { generateDrafts: false, allowAutoSubmit: opts.allowAutoSubmit }).catch((e) => console.error(e));
  }
}

/** The user confirms meeting the conditions the app cannot check itself (shown to them on the application page). */
export async function confirmEligibility(userId: string, appId: string) {
  const { app, s } = await loadOwned(userId, appId);
  const profile = await getProfile(userId);
  const { hash, texts } = eligibilityCheckItem(app.id, evaluateEligibility(s.criteria, profile).results, null);
  await db.update(applications).set({ eligibilityConfirmedHash: hash, updatedAt: new Date() }).where(eq(applications.id, app.id));
  await addEvent(app.id, "user", "eligibility", `אישרת שאת/ה עומד/ת בתנאים: ${texts.join(" · ")}`);
  await audit(userId, "application.eligibility_confirm", "application", app.id);
  return prepareApplication(userId, app.id, { generateDrafts: false });
}

/** Marks an application as not relevant: it leaves the to-do lists, auto-submit is cancelled, nothing is sent. */
export async function withdrawApplication(userId: string, appId: string) {
  const { app } = await loadOwned(userId, appId);
  if (!isPreSubmission(app.status)) throw new AppError("ניתן לסמן כלא רלוונטית רק בקשה שעוד לא הוגשה");
  await db.update(applications).set({ status: "withdrawn", autoSubmitAuthorized: false, missing: [], updatedAt: new Date() }).where(eq(applications.id, app.id));
  await addEvent(app.id, "user", "status", "הבקשה סומנה כלא רלוונטית (האישור להגשה אוטומטית בוטל)", app.status, "withdrawn");
  await audit(userId, "application.withdraw", "application", app.id);
}
