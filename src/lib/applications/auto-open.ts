// Opens applications by itself for scholarships that match the user's profile (an opt-in setting).
// Only scholarships whose conditions were actually read and checked are opened: at least one condition
// is met, none rules the user out, and the volunteering fits what the user agreed to.
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { applications, scholarships, users } from "../db/schema";
import { getProfile } from "../profile";
import { evaluateEligibility } from "../scholarships/eligibility";
import { daysUntil } from "../format";
import { notify } from "../notifications";
import { addEvent, getOrCreateApplication, prepareApplication } from "./service";
import { commitmentHours, volunteeringAcceptable } from "./compute";
import type { Criterion } from "../types";
import { isCashAward } from "../scholarships/monetary";
import { termsMatch } from "../scholarships/synonyms";

const PLACEHOLDER = /לא\s+חולצו\s+אוטומטית/;

/**
 * Opened by itself only when every required condition was checked and is met. One condition the app
 * cannot check is often the one that matters ("בני משפחה של חטופים"), so such scholarships are left
 * for the user to look at instead of producing an application that waits on them.
 */
export function worthOpening(results: { criterion: Criterion; outcome: string }[]): boolean {
  return results.length > 0 && results.every((r) => r.outcome === "met" || (r.criterion.required === false && r.outcome !== "unmet"));
}

const CLOSED_TEXT = /אין\s+הרשמה|ההרשמה\s+(נסגרה|הסתיימה)|לא\s+(נפתחה|תיפתח)\s+(ה)?הרשמה|מפרסם\s+את\s+מחזור\s+\d{4}\s+בלבד|בשנת\s+תשפ["״]?[א-ד](?![א-ת])/;
const MUNICIPAL = /עיריית\s+([^\s,.()]+(?:[\s-][^\s,.()]+)?)|המועצה\s+(?:ה)?(?:מקומית|אזורית)\s+([^\s,.()]+(?:[\s-][^\s,.()]+)?)/;

/**
 * Reasons the app should not open an application by itself even when every condition is met: the page says
 * registration is closed, or a city or council funds it (usually for its own residents, often unstated).
 */
export function openingBlocker(s: { name: string; organization?: string | null; description?: string | null }, profile: { city?: string }): string | null {
  const text = `${s.name}\n${s.organization ?? ""}\n${(s.description ?? "").replace(/(מלגות\s+דומות|עוד\s+מלגות\s+בנושא)[\s\S]*$/, "")}`;
  if (CLOSED_TEXT.test(text)) return "בדף כתוב שההרשמה סגורה או שהמחזור שפורסם ישן";
  const mun = MUNICIPAL.exec(text);
  if (mun || /ראש\s+העיר/.test(s.name)) {
    const place = (mun?.[1] ?? mun?.[2] ?? "").trim();
    if (!place || !profile.city || !(termsMatch(place, profile.city) || place.includes(profile.city) || profile.city.includes(place))) {
      return `מלגה של רשות מקומית${place ? ` (${place})` : ""} — בדרך כלל לתושביה בלבד`;
    }
  }
  return null;
}

/**
 * "כוללת התחייבות להתנדבות" cannot be settled from the text alone: it is met when the scholarship's known
 * volunteering (category and hours) fits what the user agreed to in the profile.
 */
export function settleVolunteering<T extends { criterion: Criterion; outcome: string }>(
  results: T[],
  s: { volunteerCategory: string; volunteerHours: number | null; description?: string | null },
  profile: Parameters<typeof volunteeringAcceptable>[1],
): T[] {
  const hours = commitmentHours(s.description) ?? s.volunteerHours;
  const ok = volunteeringAcceptable({ ...s, volunteerHours: hours }, profile);
  return results.map((r) =>
    r.criterion.kind === "text" && /התחייבות\s+להתנדבות/.test(r.criterion.text) && r.outcome !== "unmet" && ok ? { ...r, outcome: "met" } : r,
  );
}

export interface Match {
  scholarshipId: string;
  name: string;
  score: number;
}

/** Scholarships the user has no application for yet and is not ruled out of, best match first (pure ranking of DB rows). */
export async function findMatches(userId: string): Promise<Match[]> {
  const profile = await getProfile(userId);
  const taken = new Set((await db.select({ id: applications.scholarshipId }).from(applications).where(eq(applications.userId, userId))).map((r) => r.id));
  const rows = await db
    .select({
      id: scholarships.id,
      name: scholarships.name,
      criteria: scholarships.criteria,
      deadline: scholarships.deadline,
      status: scholarships.status,
      isSample: scholarships.isSample,
      volunteerCategory: scholarships.volunteerCategory,
      volunteerHours: scholarships.volunteerHours,
      description: scholarships.description,
      organization: scholarships.organization,
      amountMin: scholarships.amountMin,
      amountMax: scholarships.amountMax,
      amountText: scholarships.amountText,
    })
    .from(scholarships);
  const out: Match[] = [];
  for (const s of rows) {
    if (taken.has(s.id) || s.isSample || s.status === "closed") continue;
    const d = daysUntil(s.deadline);
    if (d !== null && d < 0) continue;
    const criteria = (s.criteria ?? []) as Criterion[];
    if (!criteria.length || criteria.some((c) => c.kind === "text" && PLACEHOLDER.test(c.text))) continue;
    // Only cash awards: a program's waiting list or a course is left for the user to look at.
    if (!isCashAward(s)) continue;
    if (s.volunteerCategory === "required" && !volunteeringAcceptable(s, profile)) continue;
    const e = evaluateEligibility(criteria, profile);
    if (!worthOpening(settleVolunteering(e.results, s, profile))) continue;
    if (openingBlocker(s, profile)) continue;
    out.push({ scholarshipId: s.id, name: s.name, score: e.score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Opens and prepares applications for the best new matches. Returns the scholarships opened. */
export async function autoOpenMatches(userId: string, opts: { limit?: number; allowAutoSubmit?: boolean } = {}): Promise<Match[]> {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { autoOpenApplications: true } });
  if (!u?.autoOpenApplications) return [];
  const matches = (await findMatches(userId)).slice(0, opts.limit ?? 10);
  const opened: Match[] = [];
  for (const m of matches) {
    try {
      const { app, created } = await getOrCreateApplication(userId, m.scholarshipId);
      if (!created) continue;
      await addEvent(app.id, "system", "auto_open", `הבקשה נפתחה אוטומטית: המלגה מתאימה לפרופיל שלך (התאמה ${m.score}%)`);
      await prepareApplication(userId, app.id, { allowAutoSubmit: opts.allowAutoSubmit });
      opened.push(m);
      await analyzeIfUnknown(m.scholarshipId, userId);
    } catch (e) {
      console.error("[auto-open]", m.scholarshipId, e);
    }
  }
  if (opened.length) {
    await notify({
      userId,
      priority: "important",
      type: "auto_open",
      title: opened.length === 1 ? `נפתחה בקשה חדשה למלגה שמתאימה לך: ${opened[0].name}` : `נפתחו ${opened.length} בקשות חדשות למלגות שמתאימות לך`,
      body: opened.map((m) => `• ${m.name}`).join("\n"),
      link: "/applications",
      dedupeKey: `autoopen:${opened.map((m) => m.scholarshipId).join(",")}`,
    });
  }
  return opened;
}

/** Learns whether the scholarship's form can be filled automatically (queued to the runner on free hosting). */
async function analyzeIfUnknown(scholarshipId: string, userId: string) {
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, scholarshipId), columns: { automationSupport: true, applicationUrl: true } });
  if (!s || s.automationSupport !== "unknown" || !s.applicationUrl) return;
  const { analyzeScholarshipForm } = await import("../scholarships/service");
  await analyzeScholarshipForm(scholarshipId, userId).catch((e) => console.error("[auto-open] analyze", e));
}

/** For the background runner: every user who turned the setting on. */
export async function autoOpenForAllUsers() {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.autoOpenApplications, true));
  let n = 0;
  for (const r of rows) n += (await autoOpenMatches(r.id)).length;
  return n;
}

/**
 * For users who gave the standing authorisation: submits applications that are ready (awaiting approval)
 * and whose official form can be filled automatically. prepareApplication re-checks every gate first.
 * An application whose last attempt ended unclearly is not retried here: it may have gone through, so the user checks it.
 */
export async function submitReadyForStandingUsers(beforeSubmitting?: () => Promise<void>) {
  const rows = await db
    .select({ userId: applications.userId, appId: applications.id })
    .from(applications)
    .innerJoin(users, eq(users.id, applications.userId))
    .innerJoin(scholarships, eq(scholarships.id, applications.scholarshipId))
    .where(and(eq(users.autoSubmitAll, true), eq(applications.status, "awaiting_approval"), eq(scholarships.automationSupport, "auto"), eq(scholarships.isSample, false), isNull(applications.lastError)));
  if (rows.length && beforeSubmitting) await beforeSubmitting();
  let n = 0;
  for (const r of rows) {
    const after = await prepareApplication(r.userId, r.appId, { generateDrafts: false }).catch((e) => (console.error("[standing-submit]", e), null));
    if (after && after.status !== "awaiting_approval") n++;
  }
  return n;
}

export interface Candidate {
  scholarshipId: string;
  name: string;
  score: number;
  deadline: string | null;
  status: string;
  /** Conditions the app could not settle from the profile, as written on the scholarship. */
  unclear: string[];
  met: number;
}

/**
 * Cash awards that rule nothing out for the user but were not opened because some condition could not be
 * checked from the profile. Shown to the user to decide, and used to see which conditions the app misses.
 */
export async function findCandidates(userId: string): Promise<Candidate[]> {
  const profile = await getProfile(userId);
  const taken = new Set((await db.select({ id: applications.scholarshipId }).from(applications).where(eq(applications.userId, userId))).map((r) => r.id));
  const rows = await db.select().from(scholarships);
  const out: Candidate[] = [];
  for (const s of rows) {
    if (taken.has(s.id) || s.isSample || s.status === "closed") continue;
    const d = daysUntil(s.deadline);
    if (d !== null && d < 0) continue;
    if (!isCashAward(s)) continue;
    const criteria = (s.criteria ?? []) as Criterion[];
    if (!criteria.length) continue;
    const e = evaluateEligibility(criteria, profile);
    const results = settleVolunteering(e.results, s, profile);
    const blocker = openingBlocker(s, profile);
    if (e.hasBlockingUnmet || (worthOpening(results) && !blocker)) continue;
    const met = results.filter((r) => r.outcome === "met").length;
    const unclear = results.filter((r) => r.outcome === "verify" || r.outcome === "unknown").map((r) => (r.criterion.kind === "text" ? r.criterion.text : r.explanationHe));
    if (blocker) unclear.push(blocker);
    out.push({ scholarshipId: s.id, name: s.name, score: e.score, deadline: s.deadline, status: s.status, unclear, met });
  }
  return out.sort((a, b) => b.met - a.met || b.score - a.score);
}
