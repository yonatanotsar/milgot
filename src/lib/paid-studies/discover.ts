// Finds and checks paid research participation. Runs in the background runner (open network).
// Nothing here signs anyone up: rows link to the official pages, and a row is shown only after its page
// was opened and found to mention payment.
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { paidStudies, users } from "../db/schema";
import { fetchPage } from "../discovery/fetch";
import { notify } from "../notifications";
import { POOL_SOURCES, type PoolSource } from "./sources";

const PAY_HE = /בתשלום|תמורת\s+תשלום|תשלום\s+(של|בסך|בגובה)|יקבלו\s+(תשלום|תגמול)|תגמול\s+כספי|₪|ש["״]ח|שקלים/;
const PAY_EN = /\b((financial|monetary)\s+(compensation|incentive)|will\s+be\s+(compensated|paid|reimbursed)|receive\s+(a\s+)?(compensation|payment|stipend|gift\s+card|voucher)|compensat(ed|ion)\s+for\s+(their|your|the)\s+(time|participation|travel)|reimburs(ed|ement)\s+(for|of)\s+(travel|expenses|their\s+time)|(?<!un)paid\s+(study|studies|participants?|research|experiments?|volunteers?)|(in\s+exchange\s+)?for\s+(a\s+)?(payment|pay|monetary\s+reward)|payment\s+for\s+(participation|participating|their\s+time)|stipend|remuneration|gift\s+card|\d+\s?(NIS|ILS|shekels?))\b|[$£]\s?\d+/i;

/** Whether a text says that participants are paid. */
export function mentionsPay(text: string): boolean {
  return PAY_HE.test(text) || PAY_EN.test(text);
}

/** A short phrase about the payment, as written ("40 ש״ח לשעה"), when there is one. */
export function payPhrase(text: string): string | null {
  const m =
    /(\d{1,4}(?:[.,]\d+)?\s*(?:₪|ש["״]ח|שקלים|NIS|ILS)(?:\s*(?:לשעה|לניסוי|לחצי\s+שעה|per\s+hour|per\s+session))?)/.exec(text) ??
    /([$£]\s?\d{1,4}(?:[.,]\d+)?(?:\s*(?:per\s+hour|\/\s?hr|per\s+session))?)/i.exec(text);
  return m ? m[1].replace(/\s+/g, " ").trim() : null;
}

/** Who may take part, as far as the page says it. */
export function audienceFrom(text: string): "students_of_institution" | "students" | "public" | "unknown" {
  if (/(פתוח(ה)?|פתוחים)\s+(גם\s+)?(ל)?(קהל\s+הרחב|ציבור|כל\s+אחד|שאינם\s+סטודנטים|מי\s+שאינו\s+סטודנט)|גם\s+(ל)?(מי\s+ש)?(אינם|לא)\s+סטודנטים|open\s+to\s+(the\s+)?(general\s+)?public|non-students|anyone\s+(aged|over)\s+18/i.test(text)) return "public";
  if (/סטודנטים\s+(של|ב)(אוניברסיטה|טכניון|מכון)|students\s+of\s+the\s+(university|technion)|(technion|university)\s+students\s+only|לסטודנטים\s+באוניברסיטה\s+בלבד/i.test(text)) return "students_of_institution";
  if (/סטודנטים|students/i.test(text)) return "students";
  return "unknown";
}

function sonaLinks(html: string): string[] {
  return [...new Set([...html.matchAll(/https?:\/\/[a-z0-9-]+\.sona-systems\.com\/?[^"'\s<>]*/gi)].map((m) => m[0].replace(/[).,]+$/, "")))];
}

async function liveSona(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "MilgotAssistant/0.1" } });
    if (!res.ok) return false;
    return /sona\s*systems|sona-systems/i.test(await res.text());
  } catch {
    return false;
  }
}

async function upsert(key: string, values: Partial<typeof paidStudies.$inferInsert> & { kind: string; title: string; infoUrl: string }) {
  const existing = await db.query.paidStudies.findFirst({ where: eq(paidStudies.key, key) });
  const now = new Date();
  if (existing) {
    await db.update(paidStudies).set({ ...values, checkedAt: now, updatedAt: now }).where(eq(paidStudies.id, existing.id));
    return { created: false, wasShown: existing.status === "verified" && existing.payMentioned };
  }
  await db.insert(paidStudies).values({ key, ...values, checkedAt: now });
  return { created: true, wasShown: false };
}

export async function checkPool(src: PoolSource): Promise<{ key: string; shownNow: boolean; wasShown: boolean }> {
  const key = `pool:${src.slug}`;
  const base = { kind: src.kind, title: src.title, organization: src.organization, institution: src.institution ?? null, infoUrl: src.infoUrl, online: src.online ?? null };
  try {
    const page = await fetchPage(src.infoUrl);
    const text = page.text;
    const pay = mentionsPay(text);
    let signup = sonaLinks(page.html)[0] ?? null;
    if (!signup) for (const c of src.sonaCandidates ?? []) if (await liveSona(c)) { signup = c; break; }
    const audience = audienceFrom(text);
    const r = await upsert(key, {
      ...base,
      audience,
      description: text.slice(0, 600),
      payMentioned: pay,
      payText: pay ? payPhrase(text) : null,
      signupUrl: signup ?? (src.kind === "online" ? src.infoUrl : null),
      status: "verified",
      lastError: null,
    });
    return { key, shownNow: pay, wasShown: r.wasShown };
  } catch (e) {
    const r = await upsert(key, { ...base, status: "unreachable", lastError: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    return { key, shownNow: false, wasShown: r.wasShown };
  }
}

interface CtStudy {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    descriptionModule?: { briefSummary?: string };
    eligibilityModule?: { healthyVolunteers?: boolean; eligibilityCriteria?: string; minimumAge?: string; maximumAge?: string; sex?: string };
    contactsLocationsModule?: { locations?: { facility?: string; city?: string; country?: string; status?: string }[] };
  };
}

/** "18 Years" → 18, "6 Months" → 0. */
export function ageYears(v: string | undefined): number | null {
  const m = /^(\d+)\s*(Year|Month|Week|Day)/i.exec(v ?? "");
  if (!m) return null;
  return /year/i.test(m[2]) ? Number(m[1]) : 0;
}

/** One recruiting clinical trial in Israel that accepts healthy volunteers, as a row. Null when it does not qualify. */
export function trialRow(s: CtStudy) {
  const p = s.protocolSection ?? {};
  const id = p.identificationModule?.nctId;
  const el = p.eligibilityModule ?? {};
  if (!id || p.statusModule?.overallStatus !== "RECRUITING" || el.healthyVolunteers !== true) return null;
  const sites = (p.contactsLocationsModule?.locations ?? []).filter((l) => l.country === "Israel" && (!l.status || l.status === "RECRUITING"));
  if (!sites.length) return null;
  const summary = p.descriptionModule?.briefSummary ?? "";
  const allText = `${summary}\n${el.eligibilityCriteria ?? ""}`;
  const pay = mentionsPay(allText);
  const ages = [el.minimumAge, el.maximumAge].filter(Boolean).join(" עד ");
  const sex = el.sex === "MALE" ? "גברים" : el.sex === "FEMALE" ? "נשים" : "";
  return {
    key: `ct:${id}`,
    minAge: ageYears(el.minimumAge),
    maxAge: ageYears(el.maximumAge),
    sex: el.sex === "MALE" ? "male" : el.sex === "FEMALE" ? "female" : null,
    values: {
      kind: "clinical",
      title: p.identificationModule?.briefTitle ?? id,
      organization: p.sponsorCollaboratorsModule?.leadSponsor?.name ?? "",
      audience: "public",
      description: [sex && `מיועד ל${sex}`, ages && `גילאים: ${ages}`, summary.slice(0, 500)].filter(Boolean).join(" · "),
      payMentioned: pay,
      payText: pay ? payPhrase(allText) : null,
      online: false,
      location: [...new Set(sites.map((l) => [l.facility, l.city].filter(Boolean).join(", ")))].slice(0, 3).join(" | "),
      infoUrl: `https://clinicaltrials.gov/study/${id}`,
      signupUrl: `https://clinicaltrials.gov/study/${id}#contacts-and-locations`,
      healthyVolunteers: true,
      status: "verified",
      lastError: null,
    },
  };
}

/** Recruiting trials in Israel that accept healthy volunteers, from the official ClinicalTrials.gov API. */
export async function fetchTrials(): Promise<NonNullable<ReturnType<typeof trialRow>>[]> {
  const out: NonNullable<ReturnType<typeof trialRow>>[] = [];
  let token: string | undefined;
  for (let page = 0; page < 5; page++) {
    const u = new URL("https://clinicaltrials.gov/api/v2/studies");
    u.searchParams.set("query.locn", "Israel");
    u.searchParams.set("filter.overallStatus", "RECRUITING");
    u.searchParams.set("aggFilters", "healthy:y");
    u.searchParams.set("pageSize", "100");
    if (token) u.searchParams.set("pageToken", token);
    const res = await fetch(u, { headers: { Accept: "application/json", "User-Agent": "MilgotAssistant/0.1" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`ClinicalTrials.gov החזיר ${res.status}`);
    const data = (await res.json()) as { studies?: CtStudy[]; nextPageToken?: string };
    for (const s of data.studies ?? []) {
      const r = trialRow(s);
      if (r) out.push(r);
    }
    token = data.nextPageToken;
    if (!token) break;
  }
  return out;
}

/** Checks every source, records what was found, and tells users who turned the feature on about new paid studies. */
export async function discoverPaidStudies(): Promise<{ checked: number; shown: number; newlyShown: string[]; errors: string[] }> {
  const newly: string[] = [];
  const errors: string[] = [];
  let checked = 0;
  for (const src of POOL_SOURCES) {
    const r = await checkPool(src);
    checked++;
    if (r.shownNow && !r.wasShown) newly.push(r.key);
  }
  try {
    const trials = await fetchTrials();
    const seen = new Set<string>();
    for (const t of trials) {
      const r = await upsert(t.key, { ...t.values, minAge: t.minAge, maxAge: t.maxAge, sex: t.sex });
      seen.add(t.key);
      checked++;
      if (t.values.payMentioned && !r.wasShown) newly.push(t.key);
    }
    // Trials no longer recruiting (or no longer in Israel) are hidden, not deleted.
    const all = await db.select({ key: paidStudies.key }).from(paidStudies).where(eq(paidStudies.kind, "clinical"));
    const gone = all.map((x) => x.key).filter((k) => !seen.has(k));
    if (gone.length) await db.update(paidStudies).set({ status: "closed", updatedAt: new Date() }).where(inArray(paidStudies.key, gone));
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(paidStudies)
    .where(sql`${paidStudies.status} = 'verified' and ${paidStudies.payMentioned}`);
  if (newly.length) {
    const rows = await db.select().from(paidStudies).where(inArray(paidStudies.key, newly));
    const fans = await db.select({ id: users.id }).from(users).where(eq(users.showPaidStudies, true));
    for (const u of fans)
      for (const r of rows)
        await notify({
          userId: u.id,
          priority: "normal",
          type: "paid_study",
          title: `ניסוי בתשלום חדש: ${r.title}`,
          body: [r.organization, r.payText, r.location].filter(Boolean).join(" · "),
          link: "/studies",
          dedupeKey: `paid_study:${r.key}`,
        });
  }
  return { checked, shown: n, newlyShown: newly, errors };
}
