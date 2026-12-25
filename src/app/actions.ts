"use server";
// All server actions. Every action authenticates, validates, writes an audit entry where relevant,
// and redirects back with a Hebrew success / error message.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assistantMessages, discoverySources, documents, notifications, scholarships, users } from "@/lib/db/schema";
import { clearSession, createSessionCookie, hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import { PROFILE_FIELDS } from "@/lib/profile-fields";
import { getProfile, saveProfile } from "@/lib/profile";
import { parseIsraeliDate } from "@/lib/format";
import { deleteDocument } from "@/lib/documents";
import { createUploadToken, revokeUploadTokens } from "@/lib/upload-tokens";
import {
  AppError,
  approveDraft,
  confirmEligibility,
  getOrCreateApplication,
  markSubmittedManually,
  prepareApplication,
  refreshOpenApplications,
  regenerateDraft,
  setAutoSubmit,
  setOutcome,
  submitApplication,
  updateAnswer,
  withdrawApplication,
} from "@/lib/applications/service";
import { analyzeScholarshipForm } from "@/lib/scholarships/service";
import { autoOpenMatches } from "@/lib/applications/auto-open";
import { addScholarshipFromUrl, addScholarshipsFromUrls, runDiscovery } from "@/lib/discovery/engine";
import { aiAvailable, aiErrorMessage, translateToHebrew } from "@/lib/ai/claude";
import { buildAssistantContext, offlineAssistant } from "@/lib/assistant";
import { assistantReply } from "@/lib/ai/claude";
import { DOCUMENT_TYPES } from "@/lib/i18n/he";
import type { Criterion } from "@/lib/types";

function go(path: string, msg?: { ok?: string; err?: string }): never {
  const url = new URL(path, "http://x");
  if (msg?.ok) url.searchParams.set("ok", msg.ok);
  if (msg?.err) url.searchParams.set("err", msg.err);
  redirect(url.pathname + url.search + url.hash);
}

function errMessage(e: unknown) {
  if (e instanceof AppError) return e.message;
  if (e instanceof Error && /[֐-׿]/.test(e.message)) return e.message;
  console.error(e);
  return "אירעה שגיאה בלתי צפויה. נסו שוב, ואם הבעיה חוזרת — בדקו את יומן השרת.";
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

// ---------------- Auth ----------------

export async function registerAction(fd: FormData) {
  if (!env.allowRegistration) go("/register", { err: "ההרשמה סגורה במערכת זו" });
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  const name = str(fd, "name");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) go("/register", { err: "כתובת הדוא״ל אינה תקינה" });
  if (password.length < 10) go("/register", { err: "הסיסמה חייבת לכלול לפחות 10 תווים" });
  if (password !== str(fd, "password2")) go("/register", { err: "הסיסמאות אינן תואמות" });
  const exists = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (exists) go("/register", { err: "כבר קיים משתמש עם כתובת דוא״ל זו" });
  const [u] = await db.insert(users).values({ email, passwordHash: await hashPassword(password), displayName: name }).returning();
  await saveProfile(u.id, { fullName: name, email });
  await audit(u.id, "auth.register");
  await createSessionCookie(u.id);
  go("/profile", { ok: "ברוכים הבאים! נתחיל במילוי הפרופיל — המידע יוזן פעם אחת וישמש לכל הבקשות." });
}

export async function loginAction(fd: FormData) {
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  const u = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (u?.lockedUntil && u.lockedUntil > new Date()) go("/login", { err: "החשבון ננעל זמנית עקב ניסיונות כושלים. נסו שוב בעוד 15 דקות." });
  if (!u || !(await verifyPassword(password, u.passwordHash))) {
    if (u) {
      const failed = u.failedLogins + 1;
      await db
        .update(users)
        .set({ failedLogins: failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60_000) : null })
        .where(eq(users.id, u.id));
      await audit(u.id, "auth.login_failed");
    }
    go("/login", { err: "דוא״ל או סיסמה שגויים" });
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
  await audit(u.id, "auth.login");
  await createSessionCookie(u.id);
  go("/dashboard");
}

export async function logoutAction() {
  await clearSession();
  go("/login", { ok: "התנתקת בהצלחה" });
}

// ---------------- Profile ----------------

export async function saveProfileAction(fd: FormData) {
  const u = await requireUser();
  const previous = await getProfile(u.id);
  const values: Record<string, string> = {};
  const errors: string[] = [];
  for (const f of PROFILE_FIELDS) {
    if (f.type === "multiselect") {
      values[f.key] = fd.getAll(f.key).map(String).join(",");
      continue;
    }
    let v = str(fd, f.key);
    let err: string | null = null;
    if (v && f.type === "date") {
      const iso = parseIsraeliDate(v);
      if (!iso) err = `${f.label}: התאריך "${v}" אינו תקין. יש להזין יום/חודש/שנה, למשל 31/01/2024`;
      v = iso ?? "";
    }
    if (v && f.key === "idNumber" && !/^\d{5,9}$/.test(v)) err = "מספר תעודת זהות צריך לכלול ספרות בלבד (עד 9 ספרות)";
    if (v && (f.key === "gpa" || f.key === "bagrutAverage") && (isNaN(+v) || +v < 0 || +v > 130)) err = `${f.label} צריך להיות מספר`;
    if (v && f.key === "gpa" && +v > 100) err = "ממוצע הציונים האקדמי צריך להיות מספר בין 0 ל-100";
    if (v && f.key === "psychometricScore" && (isNaN(+v) || +v < 200 || +v > 800)) err = "ציון פסיכומטרי צריך להיות בין 200 ל-800";
    if (v && f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) err = "כתובת הדוא״ל אינה תקינה";
    if (err) {
      // Keep the previous value of an invalid field; everything else the user typed is still saved.
      errors.push(err);
      if (previous[f.key] !== undefined) values[f.key] = previous[f.key];
      continue;
    }
    values[f.key] = v;
  }
  await saveProfile(u.id, values);
  await audit(u.id, "profile.update");
  await refreshOpenApplications(u.id);
  revalidatePath("/", "layout");
  if (errors.length) go("/profile", { err: `שאר הפרטים נשמרו. יש לתקן: ${errors.join(" · ")}` });
  go("/profile", { ok: "הפרופיל נשמר. כל הבקשות הפתוחות עודכנו בהתאם." });
}

// ---------------- Documents ----------------

export async function verifyDocumentAction(fd: FormData) {
  const u = await requireUser();
  const id = str(fd, "id");
  const decision = str(fd, "decision");
  const back = str(fd, "back") || "/documents";
  if (decision === "verify" && fd.get("confirm") !== "on") go(back, { err: "יש לסמן את תיבת האישור כדי לאמת את המסמך" });
  const validUntil = str(fd, "validUntil") ? parseIsraeliDate(str(fd, "validUntil")) : null;
  await db
    .update(documents)
    .set(
      decision === "verify"
        ? { status: "verified", verifiedAt: new Date(), validUntil }
        : { status: "rejected", verifiedAt: null },
    )
    .where(and(eq(documents.id, id), eq(documents.userId, u.id)));
  await audit(u.id, decision === "verify" ? "document.verify" : "document.reject", "document", id);
  await refreshOpenApplications(u.id);
  revalidatePath("/", "layout");
  go(back, { ok: decision === "verify" ? "המסמך סומן כמאומת" : "המסמך סומן כלא תקין" });
}

export async function deleteDocumentAction(fd: FormData) {
  const u = await requireUser();
  const id = str(fd, "id");
  await deleteDocument(u.id, id);
  await audit(u.id, "document.delete", "document", id);
  await refreshOpenApplications(u.id);
  revalidatePath("/", "layout");
  go("/documents", { ok: "המסמך נמחק" });
}

// ---------------- Scholarships ----------------

export async function startApplicationAction(fd: FormData) {
  const u = await requireUser();
  const sid = str(fd, "scholarshipId");
  let appId = "";
  let created = false;
  try {
    const r = await getOrCreateApplication(u.id, sid);
    appId = r.app.id;
    created = r.created;
    await prepareApplication(u.id, appId);
  } catch (e) {
    go(`/scholarships/${sid}`, { err: errMessage(e) });
  }
  revalidatePath("/", "layout");
  go(`/applications/${appId}`, { ok: created ? "הבקשה נוצרה ומולאה אוטומטית ככל האפשר" : "כבר קיימת בקשה למלגה זו — הועברת אליה (לא נוצרה כפילות)" });
}

export async function analyzeFormAction(fd: FormData) {
  const u = await requireUser();
  const sid = str(fd, "scholarshipId");
  const back = str(fd, "back") || `/scholarships/${sid}`;
  try {
    const a = await analyzeScholarshipForm(sid, u.id);
    revalidatePath("/", "layout");
    go(back, a.ok ? { ok: a.noteHe } : { err: a.noteHe });
  } catch (e) {
    if (isRedirect(e)) throw e;
    go(back, { err: `ניתוח הטופס נכשל: ${errMessage(e)}` });
  }
}

export async function addFromUrlAction(fd: FormData) {
  const u = await requireUser();
  const url = str(fd, "url");
  try {
    const r = await addScholarshipFromUrl(url);
    await audit(u.id, "scholarship.add_url", "scholarship", r.created[0], { url });
    revalidatePath("/", "layout");
    if (r.created[0]) go(`/scholarships/${r.created[0]}`, { ok: "המלגה נוספה. בדקו את הפרטים מול המקור וסמנו אותה כמאומתת." });
    go("/scholarships/new", { ok: r.log.join(" · ") || "לא נמצאה מלגה חדשה בעמוד" });
  } catch (e) {
    if (isRedirect(e)) throw e;
    go("/scholarships/new", { err: `לא ניתן היה לקרוא את העמוד: ${errMessage(e)}` });
  }
}

export async function addFromUrlsAction(fd: FormData) {
  const u = await requireUser();
  const urls = [...new Set((str(fd, "urls").match(/https?:\/\/[^\s<>"'()\[\]]+/g) ?? []).map((x) => x.replace(/[.,;:!?)]+$/, "")))].slice(0, 20);
  if (!urls.length) go("/scholarships/new", { err: "לא נמצאו קישורים בטקסט שהודבק" });
  let msg = "";
  try {
    const r = await addScholarshipsFromUrls(urls);
    await audit(u.id, "scholarship.add_url", undefined, undefined, { count: urls.length });
    revalidatePath("/", "layout");
    const parts = [`נבדקו ${urls.length} קישורים`, `נוספו ${r.created.length} מלגות חדשות`];
    if (r.updated.length) parts.push(`${r.updated.length} עודכנו`);
    if (r.notScholarship) parts.push(`${r.notScholarship} דפים לא תיארו מלגה ולא נוספו`);
    if (r.failed.length) parts.push(`${r.failed.length} דפים לא נפתחו`);
    msg = parts.join(" · ");
  } catch (e) {
    go("/scholarships/new", { err: errMessage(e) });
  }
  go("/scholarships", { ok: msg });
}

function parseCsv(s: string) {
  return s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export async function createManualScholarshipAction(fd: FormData) {
  const u = await requireUser();
  const name = str(fd, "name");
  const sourceUrl = str(fd, "sourceUrl");
  if (!name || !/^https?:\/\//.test(sourceUrl)) go("/scholarships/new", { err: "יש להזין שם מלגה וכתובת מקור תקינה (חובה לשמור מקור לכל מלגה)" });
  const deadline = str(fd, "deadline") ? parseIsraeliDate(str(fd, "deadline")) : null;
  const criteria: Criterion[] = [];
  const minGpa = parseFloat(str(fd, "minGpa"));
  if (!isNaN(minGpa)) criteria.push({ kind: "min_gpa", value: minGpa, required: true });
  const fields = parseCsv(str(fd, "fieldsOfStudy"));
  if (fields.length) criteria.push({ kind: "field_of_study", values: fields, required: true });
  const other = str(fd, "otherCriteria");
  for (const line of other.split("\n").map((l) => l.trim()).filter(Boolean)) criteria.push({ kind: "text", text: line, required: true });
  const essays = str(fd, "essays")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((q, i) => ({ key: `essay_${i + 1}`, labelHe: q, type: "essay" as const, required: true, question: q }));
  const [row] = await db
    .insert(scholarships)
    .values({
      name,
      organization: str(fd, "organization"),
      description: str(fd, "description"),
      sourceUrl,
      applicationUrl: str(fd, "applicationUrl") || sourceUrl,
      amountMax: parseInt(str(fd, "amount"), 10) || null,
      currency: str(fd, "currency") || "ILS",
      deadline,
      status: "open",
      volunteerCategory: str(fd, "volunteerCategory") || "needs_verification",
      volunteerHours: parseInt(str(fd, "volunteerHours"), 10) || null,
      classificationReason: "הוזן ידנית על ידי המשתמש",
      criteria,
      requiredDocuments: fd.getAll("requiredDocuments").map(String),
      formFields: essays,
      fieldsOfStudy: fields,
      difficulty: str(fd, "difficulty") || "medium",
      verified: fd.get("verified") === "on",
      sourceConfirmed: false,
    })
    .returning();
  await audit(u.id, "scholarship.create_manual", "scholarship", row.id);
  revalidatePath("/", "layout");
  go(`/scholarships/${row.id}`, { ok: "המלגה נוספה" });
}

export async function reviewScholarshipAction(fd: FormData) {
  const u = await requireUser();
  const id = str(fd, "id");
  const category = str(fd, "volunteerCategory");
  const tri = (k: string) => (str(fd, k) === "yes" ? true : str(fd, k) === "no" ? false : null);
  await db
    .update(scholarships)
    .set({
      volunteerCategory: ["none", "required", "needs_verification"].includes(category) ? category : "needs_verification",
      volunteerHours: parseInt(str(fd, "volunteerHours"), 10) || null,
      volunteerType: str(fd, "volunteerType") || null,
      volunteerDuration: str(fd, "volunteerDuration") || null,
      volunteerLocation: str(fd, "volunteerLocation") || null,
      volunteerFlexible: tri("volunteerFlexible"),
      volunteerRemote: tri("volunteerRemote"),
      deadline: str(fd, "deadline") ? parseIsraeliDate(str(fd, "deadline")) : null,
      amountMax: parseInt(str(fd, "amount"), 10) || null,
      classificationReason: str(fd, "classificationReason") || "סווג ידנית לאחר בדיקה מול המקור",
      verified: fd.get("verified") === "on",
      updatedAt: new Date(),
    })
    .where(eq(scholarships.id, id));
  await audit(u.id, "scholarship.review", "scholarship", id, { category });
  revalidatePath("/", "layout");
  go(`/scholarships/${id}`, { ok: "פרטי המלגה עודכנו" });
}

export async function translateScholarshipAction(fd: FormData) {
  await requireUser();
  const id = str(fd, "id");
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, id) });
  if (!s) go("/scholarships", { err: "המלגה לא נמצאה" });
  try {
    const source = s.descriptionOriginal || s.rawText || s.description;
    const he = await translateToHebrew(source.slice(0, 12000));
    await db.update(scholarships).set({ description: he, descriptionOriginal: s.descriptionOriginal ?? source }).where(eq(scholarships.id, id));
  } catch (e) {
    go(`/scholarships/${id}`, { err: aiErrorMessage(e) });
  }
  revalidatePath(`/scholarships/${id}`);
  go(`/scholarships/${id}`, { ok: "התיאור תורגם לעברית" });
}

// ---------------- Applications ----------------

function isRedirect(e: unknown) {
  return typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}

async function appAction(fd: FormData, fn: (userId: string, appId: string) => Promise<unknown>, ok: string) {
  const u = await requireUser();
  const appId = str(fd, "appId");
  // A form on another page (such as the missing-information page) may ask to come back to it.
  const back = str(fd, "back");
  const to = /^\/[a-z][\w/-]*(#[\w-]+)?$/.test(back) ? back : `/applications/${appId}`;
  try {
    await fn(u.id, appId);
  } catch (e) {
    revalidatePath(`/applications/${appId}`);
    go(to, { err: errMessage(e) });
  }
  revalidatePath("/", "layout");
  go(to, { ok });
}

export async function prepareAction(fd: FormData) {
  await appAction(fd, (u, a) => prepareApplication(u, a), "הבקשה עודכנה מהפרופיל ומהמסמכים");
}

export async function confirmEligibilityAction(fd: FormData) {
  if (fd.get("confirm") !== "on") go(`/applications/${str(fd, "appId")}`, { err: "כדי לאשר יש לסמן שבדקת את התנאים בעמוד המלגה" });
  await appAction(fd, (u, a) => confirmEligibility(u, a), "אישרת שאת/ה עומד/ת בתנאי המלגה");
}

export async function withdrawApplicationAction(fd: FormData) {
  await appAction(fd, (u, a) => withdrawApplication(u, a), "הבקשה סומנה כלא רלוונטית");
}

export async function updateAnswerAction(fd: FormData) {
  await appAction(fd, (u, a) => updateAnswer(u, a, str(fd, "fieldKey"), str(fd, "value")), "התשובה נשמרה");
}

export async function approveDraftAction(fd: FormData) {
  await appAction(fd, (u, a) => approveDraft(u, a, str(fd, "fieldKey"), str(fd, "value")), "הטיוטה אושרה");
}

export async function regenerateDraftAction(fd: FormData) {
  await appAction(fd, (u, a) => regenerateDraft(u, a, str(fd, "fieldKey")), "נוצרה טיוטה חדשה");
}

export async function setAutoSubmitAction(fd: FormData) {
  const on = str(fd, "authorize") === "yes";
  if (on && fd.get("confirm") !== "on") {
    go(`/applications/${str(fd, "appId")}`, { err: "כדי לאשר הגשה אוטומטית יש לסמן את תיבת ההצהרה" });
  }
  await appAction(fd, (u, a) => setAutoSubmit(u, a, on), on ? "ניתן אישור להגשה אוטומטית לבקשה זו" : "האישור להגשה אוטומטית בוטל");
}

export async function submitAction(fd: FormData) {
  const u = await requireUser();
  const appId = str(fd, "appId");
  if (fd.get("confirm") !== "on") go(`/applications/${appId}`, { err: "יש לאשר שבדקת את כל פרטי הבקשה לפני ההגשה" });
  let manual = false;
  let queued = false;
  try {
    const r = await submitApplication(u.id, appId, "user_click");
    manual = "manual" in r && r.manual === true;
    queued = "queued" in r && r.queued === true;
  } catch (e) {
    revalidatePath(`/applications/${appId}`);
    go(`/applications/${appId}`, { err: errMessage(e) });
  }
  revalidatePath("/", "layout");
  go(
    `/applications/${appId}${manual ? "#manual" : ""}`,
    manual
      ? { ok: "הבקשה אושרה. אתר המלגה אינו תומך בהגשה אוטומטית — עקבו אחר ההנחיות להגשה ידנית." }
      : queued
        ? { ok: "הבקשה אושרה ונכנסה לתור ההגשה. היא תוגש אוטומטית בדקות הקרובות, ותישלח אליך התראה בסיום." }
        : { ok: "הבקשה הוגשה בהצלחה!" },
  );
}

export async function markManualAction(fd: FormData) {
  await appAction(fd, (u, a) => markSubmittedManually(u, a, str(fd, "reference")), "ההגשה הידנית נרשמה");
}

export async function setOutcomeAction(fd: FormData) {
  const to = str(fd, "status") as "under_review" | "accepted" | "rejected";
  await appAction(fd, (u, a) => setOutcome(u, a, to), "הסטטוס עודכן");
}

// ---------------- Notifications ----------------

export async function markNotificationReadAction(fd: FormData) {
  const u = await requireUser();
  const id = str(fd, "id");
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.id, id), eq(notifications.userId, u.id)));
  revalidatePath("/", "layout");
  const link = str(fd, "link");
  go(link || "/notifications");
}

export async function markAllReadAction() {
  const u = await requireUser();
  await db.update(notifications).set({ read: true }).where(eq(notifications.userId, u.id));
  revalidatePath("/", "layout");
  go("/notifications", { ok: "כל ההתראות סומנו כנקראו" });
}

// ---------------- Discovery ----------------

export async function addSourceAction(fd: FormData) {
  const u = await requireUser();
  const kind = str(fd, "kind");
  const name = str(fd, "name");
  const url = str(fd, "url");
  const query = str(fd, "query");
  if (!["page", "feed", "search"].includes(kind)) go("/discovery", { err: "סוג מקור לא מוכר" });
  if ((kind === "page" || kind === "feed") && !/^https?:\/\//.test(url)) go("/discovery", { err: "יש להזין כתובת תקינה שמתחילה ב-http" });
  if (kind === "search" && !query) go("/discovery", { err: "יש להזין שאילתת חיפוש" });
  await db.insert(discoverySources).values({ kind, name: name || url || query, url: url || null, query: kind === "search" ? query || null : null, language: /[a-z]/i.test(query) && !/[֐-׿]/.test(query) ? "en" : "he" });
  await audit(u.id, "discovery.source_add", undefined, undefined, { kind, url, query });
  revalidatePath("/discovery");
  go("/discovery", { ok: "המקור נוסף" });
}

export async function toggleSourceAction(fd: FormData) {
  await requireUser();
  await db.update(discoverySources).set({ enabled: str(fd, "enabled") === "true" }).where(eq(discoverySources.id, str(fd, "id")));
  revalidatePath("/discovery");
  go("/discovery");
}

export async function deleteSourceAction(fd: FormData) {
  await requireUser();
  await db.delete(discoverySources).where(eq(discoverySources.id, str(fd, "id")));
  revalidatePath("/discovery");
  go("/discovery", { ok: "המקור הוסר" });
}

export async function runDiscoveryAction(fd: FormData) {
  const u = await requireUser();
  const sourceId = str(fd, "sourceId") || undefined;
  try {
    const r = await runDiscovery("manual", sourceId);
    await audit(u.id, "discovery.run", "discovery_run", r.runId);
    revalidatePath("/", "layout");
    go("/discovery", { ok: `הסריקה הסתיימה: ${r.created} מלגות חדשות, ${r.updated} עודכנו` });
  } catch (e) {
    if (isRedirect(e)) throw e;
    go("/discovery", { err: errMessage(e) });
  }
}

// ---------------- Settings ----------------

export async function saveSettingsAction(fd: FormData) {
  const u = await requireUser();
  const pr = str(fd, "emailMinPriority");
  await db
    .update(users)
    .set({ emailNotifications: fd.get("emailNotifications") === "on", emailMinPriority: ["critical", "important", "normal"].includes(pr) ? pr : "important" })
    .where(eq(users.id, u.id));
  await audit(u.id, "settings.update");
  go("/settings", { ok: "ההגדרות נשמרו" });
}

/** The standing authorisation to submit, without asking each time, every application that passes all checks. */
export async function setStandingAuthorizationAction(fd: FormData) {
  const u = await requireUser();
  const grant = str(fd, "authorize") === "yes";
  if (grant && fd.get("confirm") !== "on") go("/settings#automation", { err: "יש לסמן את תיבת האישור כדי לתת אישור כללי להגשה" });
  const declaration = grant && fd.get("declaration") === "on";
  await db
    .update(users)
    .set(grant ? { autoSubmitAll: true, autoSubmitAllAt: new Date(), standingDeclaration: declaration } : { autoSubmitAll: false, autoSubmitAllAt: null, standingDeclaration: false })
    .where(eq(users.id, u.id));
  await audit(u.id, grant ? "settings.autosubmit_all.grant" : "settings.autosubmit_all.revoke", "user", u.id, grant ? { declaration } : undefined);
  // Applications that are already complete go out now (or enter the submission queue).
  if (grant) await refreshOpenApplications(u.id).catch((e) => console.error(e));
  revalidatePath("/", "layout");
  go("/settings#automation", { ok: grant ? "האישור הכללי להגשה נשמר. בקשות שעוברות את כל הבדיקות יוגשו בלי לשאול אותך, ותקבל/י התראה על כל הגשה." : "האישור הכללי להגשה בוטל. מעכשיו כל הגשה תחכה לאישורך." });
}

export async function setAutoOpenAction(fd: FormData) {
  const u = await requireUser();
  const on = str(fd, "enable") === "yes";
  await db.update(users).set({ autoOpenApplications: on }).where(eq(users.id, u.id));
  await audit(u.id, on ? "settings.auto_open.enable" : "settings.auto_open.disable", "user", u.id);
  let opened = 0;
  if (on) opened = (await autoOpenMatches(u.id).catch((e) => (console.error(e), []))).length;
  revalidatePath("/", "layout");
  go("/settings#automation", {
    ok: on ? (opened ? `${opened === 1 ? "נפתחה בקשה חדשה למלגה שמתאימה" : `נפתחו ${opened} בקשות חדשות למלגות שמתאימות`} לך. בקשות נוספות ייפתחו אחרי כל סריקה.` : "פתיחת בקשות אוטומטית הופעלה. כרגע אין מלגות חדשות שמתאימות לך; המערכת תבדוק שוב אחרי כל סריקה.") : "פתיחת בקשות אוטומטית כובתה.",
  });
}

/** Creates an upload code for an assistant; returned to the page once, never stored in clear. */
export async function createUploadTokenAction(): Promise<{ token: string; expiresAt: string }> {
  const u = await requireUser();
  const { token, expiresAt } = await createUploadToken(u.id);
  await audit(u.id, "upload_code.create");
  return { token, expiresAt: expiresAt.toISOString() };
}

export async function revokeUploadTokensAction() {
  const u = await requireUser();
  await revokeUploadTokens(u.id);
  await audit(u.id, "upload_code.revoke");
  go("/settings", { ok: "כל קודי ההעלאה בוטלו" });
}

export async function changePasswordAction(fd: FormData) {
  const u = await requireUser();
  if (!(await verifyPassword(str(fd, "current"), u.passwordHash))) go("/settings", { err: "הסיסמה הנוכחית שגויה" });
  const next = str(fd, "next");
  if (next.length < 10) go("/settings", { err: "הסיסמה החדשה חייבת לכלול לפחות 10 תווים" });
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, u.id));
  await audit(u.id, "auth.password_change");
  go("/settings", { ok: "הסיסמה עודכנה" });
}

// ---------------- Assistant ----------------

export async function sendAssistantMessage(text: string): Promise<{ reply: string; error?: string }> {
  const u = await requireUser();
  const content = text.trim().slice(0, 4000);
  if (!content) return { reply: "", error: "ההודעה ריקה" };
  await db.insert(assistantMessages).values({ userId: u.id, role: "user", content });
  let reply: string;
  let error: string | undefined;
  if (aiAvailable()) {
    try {
      const history = await db.query.assistantMessages.findMany({
        where: eq(assistantMessages.userId, u.id),
        orderBy: (m, { desc }) => [desc(m.createdAt)],
        limit: 20,
      });
      const ctx = await buildAssistantContext(u.id);
      reply = await assistantReply(
        ctx,
        history.reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      );
    } catch (e) {
      error = aiErrorMessage(e);
      reply = await offlineAssistant(u.id, content);
    }
  } else {
    reply = await offlineAssistant(u.id, content);
  }
  await db.insert(assistantMessages).values({ userId: u.id, role: "assistant", content: reply });
  return { reply, error };
}

export async function clearAssistantAction() {
  const u = await requireUser();
  await db.delete(assistantMessages).where(eq(assistantMessages.userId, u.id));
  go("/assistant");
}

export async function getProfileForClient() {
  const u = await requireUser();
  return getProfile(u.id);
}

export async function setPaidStudiesAction(fd: FormData) {
  const u = await requireUser();
  const on = str(fd, "enable") === "yes";
  await db.update(users).set({ showPaidStudies: on }).where(eq(users.id, u.id));
  await audit(u.id, on ? "settings.paid_studies.enable" : "settings.paid_studies.disable", "user", u.id);
  revalidatePath("/", "layout");
  go(on ? "/studies" : "/settings#studies", { ok: on ? "ניסויים בתשלום הופעלו. תקבל/י התראה על כל ניסוי חדש שיימצא." : "ניסויים בתשלום כובו." });
}
