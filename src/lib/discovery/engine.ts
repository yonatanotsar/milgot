// Scholarship discovery: fetch configured sources, run web searches (via Claude), extract, verify against the
// source text, classify volunteering conservatively, deduplicate, record changes, and notify users.
import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "../db";
import {
  applications,
  discoveredUrls,
  discoveryRuns,
  discoverySources,
  scholarshipChanges,
  scholarships,
  users,
  type DiscoverySource,
  type NewScholarship,
  type Scholarship,
} from "../db/schema";
import { fetchFeed, fetchPage, scholarshipLinks, type PageLink } from "./fetch";
import { criteriaFromHtml, heuristicExtract, officialLink } from "./heuristic";
import { classifyVolunteering, quoteAppearsIn } from "../scholarships/classify";
import { aiAvailable, aiErrorMessage, extractScholarshipsFromText, searchScholarshipsWeb, type ExtractedScholarship } from "../ai/claude";
import { sha256 } from "../crypto";
import { daysUntil, todayIso } from "../format";
import type { Criterion, FormField } from "../types";
import { notify } from "../notifications";
import { getProfile } from "../profile";
import { evaluateEligibility } from "../scholarships/eligibility";

const BASIC_FIELDS: FormField[] = [
  { key: "fullName", labelHe: "שם מלא", type: "text", required: false, profileKey: "fullName" },
  { key: "idNumber", labelHe: "מספר תעודת זהות", type: "text", required: false, profileKey: "idNumber" },
  { key: "email", labelHe: "דואר אלקטרוני", type: "email", required: false, profileKey: "email" },
  { key: "phone", labelHe: "טלפון", type: "tel", required: false, profileKey: "phone" },
  { key: "institution", labelHe: "מוסד לימודים", type: "text", required: false, profileKey: "institution" },
  { key: "fieldOfStudy", labelHe: "תחום לימודים", type: "text", required: false, profileKey: "fieldOfStudy" },
];

class RunLog {
  lines: string[] = [];
  add(s: string) {
    this.lines.push(`${new Date().toISOString().slice(11, 19)} ${s}`);
  }
}

function numberAppears(n: number, text: string) {
  const plain = String(n);
  const withCommas = n.toLocaleString("en-US");
  return text.includes(plain) || text.includes(withCommas);
}

function dateAppears(iso: string, text: string) {
  const [y, m, d] = iso.split("-");
  const forms = [`${+d}/${+m}/${y}`, `${d}/${m}/${y}`, `${+d}.${+m}.${y}`, `${d}.${m}.${y}`, iso, `${+d}/${+m}/${y.slice(2)}`];
  return forms.some((f) => text.includes(f)) || text.includes(y);
}

function inferStatus(deadline: string | null, opensAt: string | null, fallback: string) {
  const d = daysUntil(deadline);
  if (d !== null && d < 0) return "closed";
  const o = daysUntil(opensAt);
  if (o !== null && o > 0) return "upcoming";
  return fallback;
}

/** Converts an AI extraction into a DB record, dropping any fact that cannot be confirmed in the fetched source text. */
export function fromExtraction(e: ExtractedScholarship, sourceText: string | null, sourceId: string | null): NewScholarship {
  const notes: string[] = [];
  let amountMin = e.amountMin;
  let amountMax = e.amountMax;
  let deadline = e.deadline;
  if (sourceText) {
    if (amountMax && !numberAppears(amountMax, sourceText)) {
      amountMax = null;
      notes.push("הסכום לא אומת בטקסט המקור");
    }
    if (amountMin && !numberAppears(amountMin, sourceText)) amountMin = null;
    if (deadline && !dateAppears(deadline, sourceText)) {
      deadline = null;
      notes.push("המועד האחרון לא אומת בטקסט המקור");
    }
  }
  // Volunteering: accept the AI's classification only with a verbatim quote found in the source.
  const rule = sourceText ? classifyVolunteering(sourceText) : null;
  let category = "needs_verification";
  let reason = "לא נמצאה ראיה ברורה במקור לגבי חובת התנדבות — נדרש אימות.";
  if (e.volunteer.category !== "needs_verification" && e.volunteer.evidenceQuote && sourceText && quoteAppearsIn(e.volunteer.evidenceQuote, sourceText)) {
    category = e.volunteer.category;
    reason = `על סמך ציטוט מהמקור: "${e.volunteer.evidenceQuote}"`;
    if (rule && rule.category !== "needs_verification" && rule.category !== category) {
      category = "needs_verification";
      reason = "ניתוח ה-AI והניתוח מבוסס הכללים סותרים זה את זה — נדרש אימות ידני.";
    }
  } else if (rule && rule.category !== "needs_verification") {
    category = rule.category;
    reason = rule.reasonHe;
  }
  const criteria: Criterion[] = e.criteria.map((c) => {
    const base = { required: c.required, labelHe: c.labelHe };
    switch (c.kind) {
      case "min_gpa":
      case "min_age":
      case "max_age":
      case "discharged_within_years":
      case "max_income_per_capita":
        return c.value === null ? { kind: "text", text: c.labelHe, ...base } : { kind: c.kind, value: c.value, ...base };
      case "academic_year":
        return { kind: "academic_year", values: c.values.map(Number).filter(Boolean), ...base };
      case "periphery":
      case "financial_need":
      case "first_generation":
        return { kind: c.kind, ...base };
      case "text":
        return { kind: "text", text: c.labelHe, ...base };
      default:
        return { kind: c.kind, values: c.values, ...base } as Criterion;
    }
  });
  const essays: FormField[] = e.essayQuestions.map((q, i) => ({ key: `essay_${i + 1}`, labelHe: q, type: "essay", required: true, question: q }));
  const descriptionNote = notes.length ? `\n\n(הערת מערכת: ${notes.join("; ")})` : "";
  return {
    name: e.nameHe,
    nameOriginal: e.nameOriginal,
    organization: e.organization,
    description: e.descriptionHe + descriptionNote,
    originalLanguage: e.originalLanguage === "other" ? "en" : e.originalLanguage,
    sourceUrl: e.sourceUrl,
    applicationUrl: e.applicationUrl,
    amountMin,
    amountMax,
    currency: e.currency || "ILS",
    amountText: e.amountText,
    deadline,
    opensAt: e.opensAt,
    recurrence: e.recurrence,
    status: inferStatus(deadline, e.opensAt, e.status),
    volunteerCategory: category,
    volunteerHours: category === "required" ? (e.volunteer.hours ?? rule?.hours ?? null) : null,
    volunteerType: category === "required" ? (e.volunteer.typeHe ?? rule?.type ?? null) : null,
    volunteerDuration: category === "required" ? e.volunteer.durationHe : null,
    volunteerLocation: category === "required" ? e.volunteer.locationHe : null,
    volunteerFlexible: category === "required" ? e.volunteer.flexible : null,
    volunteerRemote: category === "required" ? e.volunteer.remote : null,
    classificationReason: reason,
    criteria,
    requiredDocuments: e.requiredDocuments,
    formFields: [...BASIC_FIELDS, ...essays],
    fieldsOfStudy: e.fieldsOfStudy,
    institutions: e.institutions,
    difficulty: e.difficulty,
    automationSupport: "unknown",
    sourceConfirmed: Boolean(sourceText),
    rawText: sourceText?.slice(0, 20_000) ?? null,
    contentHash: sourceText ? sha256(sourceText) : null,
    discoverySourceId: sourceId,
    lastCheckedAt: new Date(),
  };
}

/** Aggregator pages end with "similar scholarships"; that part describes other scholarships and must not be read as this one. */
export function mainContent(text: string): string {
  const cut = text.search(/מלגות\s+דומות|מלגות\s+נוספות\s+שעשויות|Similar\s+scholarships/i);
  return cut > 200 ? text.slice(0, cut) : text;
}

/** "Name · Organisation · Site" at the top of the page text, when present. */
function organizationFromText(title: string, text: string): string | null {
  const esc = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`^\\s*${esc}\\s*·\\s*([^·\\n]{2,100}?)\\s*·`).exec(text);
  return m ? m[1].trim() : null;
}

export function fromHeuristic(url: string, title: string, fullText: string, sourceId: string | null, html?: string): NewScholarship {
  const text = mainContent(fullText);
  // Structured conditions and the link to the scholarship's own page, when the page has them.
  const listed = html ? criteriaFromHtml(html) : [];
  const official = html ? officialLink(html, url) : null;
  const h = heuristicExtract(title, text);
  const vol = classifyVolunteering(text);
  return {
    name: h.name,
    nameOriginal: h.language === "en" ? h.name : null,
    organization: organizationFromText(title, text) ?? new URL(url).hostname.replace(/^www\./, ""),
    description:
      h.language === "en"
        ? "המלגה פורסמה באנגלית. לתרגום אוטומטי של התיאור והדרישות לעברית יש להגדיר את שירות ה-AI, או לפתוח את עמוד המקור."
        : text.slice(0, 600),
    descriptionOriginal: h.language === "en" ? text.slice(0, 2000) : null,
    originalLanguage: h.language,
    sourceUrl: url,
    applicationUrl: official ?? url,
    amountMax: h.amount,
    currency: h.currency,
    amountText: h.amountText,
    deadline: h.deadline,
    status: inferStatus(h.deadline, null, "unknown"),
    volunteerCategory: vol.category,
    volunteerHours: vol.hours,
    volunteerType: vol.type,
    volunteerFlexible: vol.flexible,
    volunteerRemote: vol.remote,
    classificationReason: vol.reasonHe,
    criteria: listed.length ? listed : [{ kind: "text", text: "תנאי הזכאות לא חולצו אוטומטית — יש לקרוא אותם בעמוד המקור", required: true }],
    requiredDocuments: h.requiredDocuments,
    formFields: BASIC_FIELDS,
    difficulty: "medium",
    automationSupport: "unknown",
    sourceConfirmed: true,
    rawText: text.slice(0, 20_000),
    contentHash: sha256(text),
    discoverySourceId: sourceId,
    lastCheckedAt: new Date(),
  };
}

const TRACKED: (keyof Scholarship)[] = ["deadline", "amountMin", "amountMax", "volunteerCategory", "criteria", "requiredDocuments", "applicationUrl"];
const TRACKED_LABEL: Record<string, string> = {
  deadline: "מועד אחרון",
  amountMin: "סכום",
  amountMax: "סכום",
  volunteerCategory: "דרישת התנדבות",
  criteria: "תנאי זכאות",
  requiredDocuments: "מסמכים נדרשים",
  applicationUrl: "כתובת הגשה",
};

export async function upsertScholarship(rec: NewScholarship, log?: RunLog): Promise<{ id: string; created: boolean; changed: boolean }> {
  const candidates = await db.select().from(scholarships).where(eq(scholarships.sourceUrl, rec.sourceUrl));
  const existing = candidates.find((c) => c.name === rec.name) ?? (candidates.length === 1 ? candidates[0] : undefined);
  if (!existing) {
    const [row] = await db.insert(scholarships).values(rec).onConflictDoNothing().returning();
    if (!row) return { id: "", created: false, changed: false };
    log?.add(`נוספה מלגה חדשה: ${rec.name}`);
    return { id: row.id, created: true, changed: false };
  }
  const changed = TRACKED.filter((k) => JSON.stringify(existing[k] ?? null) !== JSON.stringify((rec as Record<string, unknown>)[k] ?? null));
  if (changed.length) {
    const summary = `עודכנו: ${[...new Set(changed.map((k) => TRACKED_LABEL[k]))].join(", ")}`;
    await db.insert(scholarshipChanges).values({ scholarshipId: existing.id, summary });
    log?.add(`שינוי במלגה "${existing.name}": ${summary}`);
    const affected = await db.select().from(applications).where(eq(applications.scholarshipId, existing.id));
    for (const a of affected) {
      await notify({
        userId: a.userId,
        priority: "important",
        type: "requirements_changed",
        title: `שינוי בדרישות המלגה: ${existing.name}`,
        body: `${summary}.${existing.verified ? " המלגה סומנה כמאומתת ידנית, ולכן השינוי לא הוחל אוטומטית — יש לבדוק מול המקור." : ""}`,
        link: `/scholarships/${existing.id}`,
        dedupeKey: `change:${existing.id}:${sha256(summary + JSON.stringify(rec.deadline) + JSON.stringify(rec.criteria))}`,
      });
    }
  }
  if (!existing.verified) {
    const { formFields: _ff, automationSupport: _as, ...rest } = rec;
    // A page that names no opening date does not erase a known future one (e.g. "submissions open in June").
    if (!rest.opensAt && existing.opensAt && (daysUntil(existing.opensAt) ?? -1) > 0) {
      rest.opensAt = existing.opensAt;
      if (rest.status === "unknown") rest.status = "upcoming";
    }
    // Keep form analysis results; refresh everything else.
    await db
      .update(scholarships)
      .set({ ...rest, ...(existing.automationSupport === "unknown" ? { formFields: rec.formFields } : {}), updatedAt: new Date(), lastCheckedAt: new Date() })
      .where(eq(scholarships.id, existing.id));
  } else {
    await db.update(scholarships).set({ lastCheckedAt: new Date() }).where(eq(scholarships.id, existing.id));
  }
  return { id: existing.id, created: false, changed: changed.length > 0 };
}

/** Process one URL: fetch, extract (AI or heuristic), upsert. Returns ids of created/updated scholarships. */
export async function processUrl(
  url: string,
  sourceId: string | null,
  log: RunLog,
  opts: { skipIfUnchangedHash?: string | null; volunteerHint?: { category: "none"; sourceName: string } | null } = {},
) {
  const page = await fetchPage(url);
  const hash = sha256(page.text);
  if (opts.skipIfUnchangedHash && opts.skipIfUnchangedHash === hash) {
    log.add(`ללא שינוי בתוכן: ${url}`);
    return { hash, created: [] as string[], updated: [] as string[], found: 0 };
  }
  const created: string[] = [];
  const updated: string[] = [];
  let records: NewScholarship[];
  if (aiAvailable()) {
    try {
      const extracted = await extractScholarshipsFromText(page.url, page.text);
      records = extracted.map((e) => fromExtraction({ ...e, sourceUrl: e.sourceUrl?.startsWith("http") ? e.sourceUrl : page.url }, page.text, sourceId));
      log.add(`חולצו ${records.length} מלגות מ-${url} באמצעות AI`);
    } catch (err) {
      log.add(`שגיאת AI (${aiErrorMessage(err)}) — משתמש בחילוץ מבוסס כללים`);
      records = [fromHeuristic(page.url, page.title, page.text, sourceId, page.html)];
    }
  } else {
    records = looksLikeScholarshipPage(page.title, page.text) ? [fromHeuristic(page.url, page.title, page.text, sourceId, page.html)] : [];
    log.add(`חילוץ מבוסס כללים מ-${url}: ${records.length ? "נמצאה מלגה" : "לא נמצא תוכן של מלגה"}`);
  }
  for (const r of records) {
    // The page is silent about volunteering, but the source lists it as a scholarship without volunteering: say so and where it came from.
    if (opts.volunteerHint && r.volunteerCategory === "needs_verification") {
      r.volunteerCategory = "none";
      r.classificationReason = `בעמוד המלגה לא נמצאה דרישת התנדבות, והמקור "${opts.volunteerHint.sourceName}" מסווג אותה כמלגה בלי התנדבות. מומלץ לוודא באתר הרשמי לפני ההגשה.`;
    }
    const res = await upsertScholarship(r, log);
    if (res.created) created.push(res.id);
    else if (res.changed) updated.push(res.id);
  }
  return { hash, created, updated, found: records.length };
}

/**
 * Without AI, a page is treated as a scholarship only if it clearly describes one: it mentions a scholarship
 * and also a deadline, an amount or eligibility / application terms. This keeps news items and menus out.
 */
export function looksLikeScholarshipPage(title: string, text: string) {
  if (!/מלג|scholarship|grant|מענק|fellowship/i.test(`${title} ${text.slice(0, 5000)}`)) return false;
  const h = heuristicExtract(title, text);
  return !!(h.deadline || h.amount || /זכא|תנאי|להגשה|הגשת\s+(ה)?בקש|הרשמה|eligib|requirement|how\s+to\s+apply|deadline/i.test(text));
}

const RECHECK_DAYS = 7;
/** A click in the app waits for the scan, so it stays short; the scheduled runner has time for big lists. */
const maxLinksPerSource = () => (process.env.MILGOT_RUNNER === "1" ? 400 : 25);

/** Follows links (from a list page or a feed), skipping ones checked in the last week. */
async function processLinks(links: PageLink[], src: DiscoverySource, log: RunLog) {
  const created: string[] = [];
  const updated: string[] = [];
  const since = new Date(Date.now() - RECHECK_DAYS * 86400_000);
  const recent = new Set(
    (await db.select({ url: discoveredUrls.url }).from(discoveredUrls).where(and(inArray(discoveredUrls.url, links.map((l) => l.url).concat("")), gt(discoveredUrls.checkedAt, since)))).map((r) => r.url),
  );
  const todo = links.filter((l) => !recent.has(l.url)).slice(0, maxLinksPerSource());
  log.add(`"${src.name}": ${links.length} קישורים למלגות, ${todo.length} לבדיקה עכשיו`);
  for (const l of todo) {
    let result = "no_scholarship";
    try {
      const r = await processUrl(l.url, src.id, log, {
        volunteerHint: src.volunteerHint === "none" ? { category: "none", sourceName: src.name } : null,
      });
      created.push(...r.created);
      updated.push(...r.updated);
      if (r.created.length || r.updated.length || r.found) result = "scholarship";
    } catch (err) {
      result = "error";
      log.add(`לא ניתן לקרוא את ${l.url}: ${(err as Error).message}`);
    }
    await db
      .insert(discoveredUrls)
      .values({ url: l.url, sourceId: src.id, result, checkedAt: new Date() })
      .onConflictDoUpdate({ target: discoveredUrls.url, set: { result, checkedAt: new Date() } });
    await new Promise((res) => setTimeout(res, 800)); // be polite to the sites
  }
  return { created, updated };
}

async function runSource(src: DiscoverySource, log: RunLog) {
  const created: string[] = [];
  const updated: string[] = [];
  if (src.kind === "page" && src.url) {
    const page = await fetchPage(src.url);
    // An optional link filter (stored in `query` for page sources) keeps only links to single scholarships, e.g. "/scholarship/".
    const filter = src.query?.trim();
    const links = scholarshipLinks(page.html, page.url).filter((l) => !filter || l.url.includes(filter));
    if (filter || (!aiAvailable() && links.length >= 3)) {
      // A list / directory of scholarships: each linked page is examined as its own scholarship.
      const r = await processLinks(links, src, log);
      created.push(...r.created);
      updated.push(...r.updated);
    } else {
      const r = await processUrl(src.url, src.id, log, { skipIfUnchangedHash: src.lastContentHash });
      created.push(...r.created);
      updated.push(...r.updated);
      await db.update(discoverySources).set({ lastContentHash: r.hash }).where(eq(discoverySources.id, src.id));
    }
  } else if (src.kind === "feed" && src.url) {
    const filter = src.query?.trim();
    const items = (await fetchFeed(src.url)).filter((l) => !filter || l.url.includes(filter));
    const r = await processLinks(items, src, log);
    created.push(...r.created);
    updated.push(...r.updated);
  } else if (src.kind === "search" && src.query) {
    if (!aiAvailable()) {
      log.add(`דילוג על חיפוש "${src.query}" — חיפוש בכל האינטרנט דורש חיבור לשירות ה-AI`);
      return { created, updated, status: "לא פעיל (דורש חיבור AI)" };
    }
    const hits = await searchScholarshipsWeb(src.query);
    log.add(`חיפוש "${src.query}": ${hits.length} תוצאות`);
    for (const h of hits.slice(0, 6)) {
      try {
        const r = await processUrl(h.url, src.id, log);
        created.push(...r.created);
        updated.push(...r.updated);
      } catch (err) {
        log.add(`לא ניתן לקרוא את ${h.url}: ${(err as Error).message}`);
      }
    }
  }
  return { created, updated, status: `הצליח: ${created.length} חדשות, ${updated.length} עודכנו` };
}

export async function runDiscovery(trigger: "manual" | "scheduled" = "manual", onlySourceId?: string) {
  const [run] = await db.insert(discoveryRuns).values({ trigger }).returning();
  const log = new RunLog();
  const sources = await db
    .select()
    .from(discoverySources)
    .where(onlySourceId ? eq(discoverySources.id, onlySourceId) : eq(discoverySources.enabled, true));
  log.add(`התחלת סריקה של ${sources.length} מקורות`);
  const created: string[] = [];
  const updated: string[] = [];
  for (const src of sources) {
    try {
      const r = await runSource(src, log);
      created.push(...r.created);
      updated.push(...r.updated);
      await db.update(discoverySources).set({ lastRunAt: new Date(), lastStatus: r.status }).where(eq(discoverySources.id, src.id));
    } catch (err) {
      const msg = (err as Error).message;
      log.add(`שגיאה במקור "${src.name}": ${msg}`);
      await db.update(discoverySources).set({ lastRunAt: new Date(), lastStatus: `שגיאה: ${msg}` }).where(eq(discoverySources.id, src.id));
    }
  }
  await expireClosedScholarships();
  if (created.length) await notifyNewScholarships(created);
  log.add(`הסתיים: ${created.length} חדשות, ${updated.length} עודכנו`);
  // Also to the server log, so a run can be checked from the hosting dashboard.
  console.log(`[discovery] ${trigger}: ${sources.length} sources, ${created.length} new, ${updated.length} updated`);
  await db
    .update(discoveryRuns)
    .set({ status: "done", found: created.length + updated.length, created: created.length, updated: updated.length, log: log.lines, finishedAt: new Date() })
    .where(eq(discoveryRuns.id, run.id));
  return { runId: run.id, created: created.length, updated: updated.length, log: log.lines };
}

export async function addScholarshipFromUrl(url: string) {
  const log = new RunLog();
  const r = await processUrl(url, null, log);
  if (r.created.length) await notifyNewScholarships(r.created);
  return { ...r, log: log.lines };
}

/** Adds scholarships from a pasted list of links (e.g. results Claude found). Each link is checked against its page. */
export async function addScholarshipsFromUrls(urls: string[]) {
  const log = new RunLog();
  const created: string[] = [];
  const updated: string[] = [];
  const failed: string[] = [];
  let notScholarship = 0;
  for (const url of urls) {
    try {
      const r = await processUrl(url, null, log);
      created.push(...r.created);
      updated.push(...r.updated);
      if (!r.found) notScholarship++;
    } catch (err) {
      failed.push(url);
      log.add(`לא ניתן לקרוא את ${url}: ${(err as Error).message}`);
    }
  }
  if (created.length) await notifyNewScholarships(created);
  return { created, updated, failed, notScholarship, log: log.lines };
}

export async function expireClosedScholarships() {
  const all = await db.select({ id: scholarships.id, deadline: scholarships.deadline, status: scholarships.status }).from(scholarships);
  const today = todayIso();
  const toClose = all.filter((s) => s.deadline && s.deadline < today && s.status !== "closed").map((s) => s.id);
  if (toClose.length) await db.update(scholarships).set({ status: "closed" }).where(inArray(scholarships.id, toClose));
}

/** One notification per matching new scholarship (important) plus a single summary for the rest. */
export async function notifyNewScholarships(ids: string[]) {
  const rows = await db.select().from(scholarships).where(inArray(scholarships.id, ids));
  const allUsers = await db.select({ id: users.id }).from(users);
  for (const u of allUsers) {
    const profile = await getProfile(u.id);
    let others = 0;
    for (const s of rows) {
      const e = evaluateEligibility(s.criteria, profile);
      if (e.score >= 60 && !e.hasBlockingUnmet) {
        await notify({
          userId: u.id,
          priority: "important",
          type: "new_match",
          title: `נמצאה מלגה מתאימה: ${s.name}`,
          body: `ציון התאמה משוער: ${e.score}/100. ${e.summaryHe}`,
          link: `/scholarships/${s.id}`,
          dedupeKey: `match:${s.id}`,
        });
      } else others++;
    }
    if (others) {
      await notify({
        userId: u.id,
        priority: "normal",
        type: "new_scholarships",
        title: `התגלו ${others} מלגות חדשות`,
        body: "מלגות חדשות נוספו למאגר. ייתכן שחלקן דורשות השלמת פרטים בפרופיל כדי להעריך התאמה.",
        link: "/scholarships?sort=new",
        dedupeKey: `new:${ids.sort().join(",").slice(0, 200)}:${u.id}`,
      });
    }
  }
}

export async function setSourceEnabled(id: string, enabled: boolean) {
  await db.update(discoverySources).set({ enabled }).where(and(eq(discoverySources.id, id)));
}
