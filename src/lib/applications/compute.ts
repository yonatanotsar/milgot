// Pure application logic (no I/O): autofill from verified data, missing-information detection,
// completion percentage, next status, and the submission guard. Unit-tested in tests/.
import type { Answer, ApplicationStatus, FormField, MissingItem } from "../types";
import type { Profile } from "../profile";
import { DOCUMENT_TYPES } from "../i18n/he";
import { displayProfileValue, profileFieldLabel } from "../profile-fields";
import { daysUntil } from "../format";
import { mapLabelToProfileKey } from "../automation/field-map";

export interface DocLite {
  id: string;
  type: string;
  status: string;
  fileName: string;
}

/**
 * A "the details I gave are true" declaration, which the user may let the app tick under the standing
 * authorisation. Anything that commits the user to more (terms, obligations, consent) is not one.
 */
export function isTruthDeclaration(label: string): boolean {
  if (/מתחייב|התחייבות|מסכים|מסכימה|תקנון|תנאי\s+(ה)?שימוש|הסכמה|agree|commit|terms|consent/i.test(label)) return false;
  return /(מצהיר|מאשר|מאשרת).{0,40}(נכונ|אמת|מדויק|מלא)|הפרטים\s+(ש.{0,15})?נכונים|(true|accurate|correct)\s+and\s+(complete|correct|accurate)/i.test(label);
}

/** Whether a scholarship's volunteering fits what the user said they are willing to do (for submitting without asking). */
/**
 * Total hours of a volunteering commitment, from the "התחייבות:" line of the page. "3 שעות שבועיות
 * (100 שעות במלגה)" is 100 and "300 שעות, כ-30 שעות בשבוע" is 300: the largest yearly figure counts, and
 * a weekly figure alone is turned into a year (30 weeks). Null when no hours are written.
 */
export function commitmentHours(description: string | null | undefined): number | null {
  const m = /התחייבות\s*:([^\n]{0,300})/.exec(description ?? "");
  if (!m) return null;
  const text = m[1];
  let total: number | null = null;
  let weekly: number | null = null;
  for (const h of text.matchAll(/(\d{1,4})\s*שעות(\s*(?:בשבוע|שבועיות|לשבוע))?/g)) {
    const n = Number(h[1]);
    if (h[2]) weekly = Math.max(weekly ?? 0, n);
    else total = Math.max(total ?? 0, n);
  }
  return total ?? (weekly !== null ? weekly * 30 : null);
}

export function volunteeringAcceptable(s: { volunteerCategory: string; volunteerHours: number | null }, p: Profile): boolean {
  if (s.volunteerCategory === "none") return true;
  if (s.volunteerCategory !== "required" || p.volunteerPreference === "no") return false;
  const max = Number(p.maxVolunteerHours);
  return s.volunteerHours !== null && Number.isFinite(max) && max > 0 && s.volunteerHours <= max;
}

export interface ScholarshipLite {
  id: string;
  name: string;
  formFields: FormField[];
  requiredDocuments: string[];
  deadline: string | null;
  automationSupport: string;
}

export const PRE_SUBMISSION: ApplicationStatus[] = [
  "discovered",
  "eligibility_confirmed",
  "missing_info",
  "ready_for_review",
  "awaiting_approval",
];

export function isPreSubmission(s: string) {
  return PRE_SUBMISSION.includes(s as ApplicationStatus);
}

/** All fields the application needs: the form fields plus a file field for every required document not already on the form. */
export function effectiveFields(s: ScholarshipLite): FormField[] {
  // Matched again with the current label patterns, so forms analysed earlier benefit from later fixes.
  const fields = s.formFields.map((f) =>
    ["text", "select", "email", "tel", "date", "number"].includes(f.type) ? { ...f, profileKey: mapLabelToProfileKey(f.labelHe) } : f,
  );
  const docTypesOnForm = new Set(fields.filter((f) => f.documentType).map((f) => f.documentType));
  for (const t of s.requiredDocuments) {
    if (!docTypesOnForm.has(t)) {
      fields.push({ key: `doc_${t}`, labelHe: DOCUMENT_TYPES[t] ?? t, type: "file", required: true, documentType: t });
    }
  }
  return fields;
}

/**
 * A profile value, including first and last name taken from the full name. Only a two-word name is split:
 * with more words it is not known which belong to the family name, so the field is left for the user.
 */
function profileValue(profile: Profile, key: string): string | undefined {
  if (key === "firstName" || key === "lastName") {
    const parts = String(profile.fullName ?? "").trim().split(/\s+/).filter(Boolean);
    if (parts.length !== 2) return undefined;
    return key === "firstName" ? parts[0] : parts[1];
  }
  const v = (profile as Record<string, unknown>)[key];
  return v === undefined || v === null ? undefined : (v as string);
}

function pickDocument(docs: DocLite[], type: string): DocLite | undefined {
  return docs.find((d) => d.type === type && d.status === "verified") ?? docs.find((d) => d.type === type && d.status === "uploaded");
}

/** A first-year student has no university grades yet; the bagrut certificate or psychometric score is what they can show. */
export const TRANSCRIPT_SUBSTITUTES = ["bagrut_certificate", "psychometric_score"] as const;

export function isFirstYear(profile: Profile): boolean {
  const y = Number(profile.academicYear);
  return !profile.gpa && Number.isFinite(y) && y <= 1;
}

/** The document to attach for a requested type; for a first-year student, a bagrut / psychometric document stands in for a transcript. */
function pickForField(docs: DocLite[], type: string, profile: Profile): { doc?: DocLite; substitute?: string } {
  const doc = pickDocument(docs, type);
  if (doc || type !== "transcript" || !isFirstYear(profile)) return { doc };
  const subs = TRANSCRIPT_SUBSTITUTES.map((t) => pickDocument(docs, t)).filter((d): d is DocLite => !!d);
  const best = subs.find((d) => d.status === "verified") ?? subs[0];
  return best ? { doc: best, substitute: best.type } : {};
}

/**
 * Conditions the app cannot check by itself (free text, or missing data) must be confirmed by the user before
 * an application counts as ready: a fingerprint of those conditions is stored when the user confirms them.
 */
export function eligibilityCheckItem(
  appId: string,
  results: { criterion: { kind: string; text?: string; labelHe?: string }; outcome: string; explanationHe: string }[],
  confirmedHash: string | null,
): { item: MissingItem | null; hash: string; texts: string[] } {
  const toCheck = results.filter((r) => r.outcome === "verify");
  const texts = toCheck.map((r) => r.criterion.text ?? r.criterion.labelHe ?? r.explanationHe);
  const hash = fingerprint(texts.join("\n"));
  if (!texts.length || confirmedHash === hash) return { item: null, hash, texts };
  return {
    item: { kind: "eligibility_check", key: `elig:${appId}`, labelHe: `אישור שאת/ה עומד/ת בתנאי המלגה (${texts.length} תנאים לבדיקה)` },
    hash,
    texts,
  };
}

/** Small stable fingerprint (FNV-1a) — pure, so it can run anywhere. */
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

export interface ComputeResult {
  answers: Record<string, Answer>;
  missing: MissingItem[];
  completion: number;
  essaysNeedingDraft: FormField[];
}

export function computeApplication(
  applicationId: string,
  s: ScholarshipLite,
  profile: Profile,
  docs: DocLite[],
  previous: Record<string, Answer>,
  opts: { standingDeclaration?: boolean } = {},
): ComputeResult {
  const now = new Date().toISOString();
  const answers: Record<string, Answer> = {};
  const missing: MissingItem[] = [];
  const essaysNeedingDraft: FormField[] = [];
  const fields = effectiveFields(s);
  let requiredCount = 0;
  let requiredDone = 0;

  for (const f of fields) {
    const prev = previous[f.key];
    if (f.required) requiredCount++;
    let done = false;

    if (f.type === "file" && f.documentType) {
      const { doc, substitute } = pickForField(docs, f.documentType, profile);
      const label = DOCUMENT_TYPES[f.documentType] ?? f.labelHe;
      if (!doc) {
        const firstYearNote = f.documentType === "transcript" && isFirstYear(profile) ? " (בשנה א' אפשר להעלות תעודת בגרות או אישור ציון פסיכומטרי)" : "";
        if (f.required) missing.push({ kind: "document", key: `doc:${f.documentType}`, labelHe: label + firstYearNote, fieldKey: f.key });
      } else {
        const verified = doc.status === "verified";
        // Said openly in the application: this is the bagrut / psychometric document, sent because there are no grades yet.
        const value = substitute ? `${doc.fileName} — ${DOCUMENT_TYPES[substitute]} (במקום גיליון ציונים: סטודנט/ית בשנה א')` : doc.fileName;
        answers[f.key] = { value, source: "document", verified, documentId: doc.id, updatedAt: now };
        if (verified) done = true;
        else if (f.required)
          missing.push({ kind: "document_unverified", key: `docverify:${f.documentType}`, labelHe: `אימות המסמך: ${substitute ? DOCUMENT_TYPES[substitute] : label}`, fieldKey: f.key });
      }
    } else if (f.type === "essay") {
      if (prev && prev.value.trim()) {
        answers[f.key] = prev;
        if (prev.source === "user" || prev.approved) done = true;
        else if (f.required)
          missing.push({ kind: "draft_approval", key: `draft:${applicationId}:${f.key}`, labelHe: `אישור טיוטה: ${f.labelHe}`, fieldKey: f.key });
      } else {
        essaysNeedingDraft.push(f);
        if (f.required) missing.push({ kind: "answer", key: `answer:${applicationId}:${f.key}`, labelHe: `תשובה פתוחה: ${f.labelHe}`, fieldKey: f.key });
      }
    } else if (prev && prev.source === "user" && prev.value.trim()) {
      // Values the user typed directly into this application take precedence.
      answers[f.key] = prev;
      done = true;
    } else if (f.profileKey) {
      const raw = profileValue(profile, f.profileKey);
      if (raw) {
        answers[f.key] = { value: displayProfileValue(f.profileKey, raw), source: "profile", verified: true, updatedAt: now };
        done = true;
      } else if (f.required && (f.profileKey === "firstName" || f.profileKey === "lastName")) {
        // Not a profile field of its own: the user types it into this application.
        missing.push({ kind: "answer", key: `answer:${applicationId}:${f.key}`, labelHe: f.labelHe, fieldKey: f.key });
      } else if (f.required) {
        missing.push({ kind: "profile_field", key: `profile:${f.profileKey}`, labelHe: profileFieldLabel(f.profileKey), fieldKey: f.key });
      }
    } else if (f.type === "checkbox") {
      // Declarations must be ticked by the user personally — never auto-ticked.
      if (prev?.source === "user" && prev.value === "true") {
        answers[f.key] = prev;
        done = true;
      } else if (opts.standingDeclaration && isTruthDeclaration(f.labelHe)) {
        // Ticked under the standing authorisation the user gave in Settings, and shown as such.
        answers[f.key] = { value: "true", source: "standing", verified: true, approved: true, updatedAt: now };
        done = true;
      } else if (f.required) {
        missing.push({ kind: "answer", key: `answer:${applicationId}:${f.key}`, labelHe: `הצהרה: ${f.labelHe}`, fieldKey: f.key });
      }
    } else if (f.required) {
      missing.push({ kind: "answer", key: `answer:${applicationId}:${f.key}`, labelHe: f.labelHe, fieldKey: f.key });
    }
    if (f.required && done) requiredDone++;
  }

  const completion = requiredCount ? Math.round((requiredDone / requiredCount) * 100) : 100;
  return { answers, missing, completion, essaysNeedingDraft };
}

export function nextStatus(
  current: string,
  input: { missing: MissingItem[]; eligibilityScore: number; blocking: boolean; deadline: string | null },
): ApplicationStatus {
  if (!isPreSubmission(current)) return current as ApplicationStatus;
  const d = daysUntil(input.deadline);
  if (d !== null && d < 0) return "expired";
  const hard = input.missing.filter((m) => m.kind !== "draft_approval");
  if (hard.length) return "missing_info";
  if (input.missing.length) return "ready_for_review";
  if (input.blocking) return "discovered";
  return "awaiting_approval";
}

export interface SubmitCheck {
  ok: boolean;
  reasons: string[];
}

/**
 * The single gate every submission passes through. `approval` is either the user's explicit click
 * ("user_click") or the standing per-application authorisation ("auto").
 */
export function canSubmit(
  app: { status: string; missing: MissingItem[]; answers: Record<string, Answer>; autoSubmitAuthorized: boolean },
  s: ScholarshipLite,
  approval: "user_click" | "auto",
): SubmitCheck {
  const reasons: string[] = [];
  if (!isPreSubmission(app.status)) reasons.push("הבקשה כבר הוגשה או נסגרה — לא תוגש פעמיים.");
  const d = daysUntil(s.deadline);
  if (d !== null && d < 0) reasons.push("המועד האחרון להגשה עבר.");
  if (app.missing.length) reasons.push(`חסרים ${app.missing.length} פריטים: ${app.missing.map((m) => m.labelHe).join(", ")}.`);
  for (const f of effectiveFields(s)) {
    if (!f.required) continue;
    const a = app.answers[f.key];
    if (!a || !a.value.trim()) reasons.push(`השדה "${f.labelHe}" ריק.`);
    else if (!a.verified && !(a.source === "draft" && a.approved)) reasons.push(`השדה "${f.labelHe}" לא אומת.`);
    if (a?.source === "draft" && !a.approved) reasons.push(`הטיוטה "${f.labelHe}" לא אושרה על ידך.`);
  }
  if (approval === "auto") {
    if (app.status !== "awaiting_approval") reasons.push("הבקשה אינה מוכנה להגשה (יש תנאים או פרטים שלא הושלמו).");
    if (!app.autoSubmitAuthorized) reasons.push("לא ניתן אישור מפורש להגשה אוטומטית לבקשה זו.");
    if (s.automationSupport !== "auto") reasons.push("אתר המלגה אינו תומך בהגשה אוטומטית — נדרשת הגשה ידנית מודרכת.");
  }
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

/** Groups missing items across applications so that each document/field is requested only once. */
export function aggregateMissing(
  apps: { id: string; scholarshipName: string; missing: MissingItem[] }[],
): { key: string; kind: MissingItem["kind"]; labelHe: string; applications: { id: string; name: string }[] }[] {
  const map = new Map<string, { key: string; kind: MissingItem["kind"]; labelHe: string; applications: { id: string; name: string }[] }>();
  for (const a of apps) {
    for (const m of a.missing) {
      const e = map.get(m.key) ?? { key: m.key, kind: m.kind, labelHe: m.labelHe, applications: [] };
      if (!e.applications.some((x) => x.id === a.id)) e.applications.push({ id: a.id, name: a.scholarshipName });
      map.set(m.key, e);
    }
  }
  const order: Record<string, number> = { document: 0, profile_field: 1, document_unverified: 2, answer: 3, draft_approval: 4 };
  return [...map.values()].sort((x, y) => order[x.kind] - order[y.kind] || y.applications.length - x.applications.length);
}

export function missingSummaryHe(name: string, completion: number, missing: MissingItem[]): string {
  if (!missing.length) return `הבקשה למלגה "${name}" מוכנה (${completion}%).`;
  return `הבקשה למלגה "${name}" הושלמה ב־${completion}%.\n\nמידע חסר:\n${missing.map((m) => `• ${m.labelHe}`).join("\n")}\n\nנא להעלות את המסמכים החסרים או להשלים את המידע.`;
}
