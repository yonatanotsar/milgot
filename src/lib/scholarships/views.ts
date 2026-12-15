// Read models combining scholarships with the user's eligibility, applications and documents.
import { eq } from "drizzle-orm";
import { db } from "../db";
import { applications, documents, scholarships, type Application, type Scholarship } from "../db/schema";
import { getProfile, type Profile } from "../profile";
import { evaluateEligibility, priorityScore } from "./eligibility";
import { effectiveFields } from "../applications/compute";
import { DOCUMENT_TYPES } from "../i18n/he";
import { expandTerm, normalizeTerm, termsMatch } from "./synonyms";
import { daysUntil } from "../format";
import type { EligibilityResult } from "../types";

export interface ScholarshipView {
  s: Scholarship;
  eligibility: EligibilityResult;
  priority: number;
  application: Application | null;
  missingDocuments: string[];
}

export interface ScholarshipFilters {
  q?: string;
  minAmount?: number;
  maxDays?: number;
  minScore?: number;
  field?: string;
  institution?: string;
  volunteer?: string;
  appStatus?: string;
  includeClosed?: boolean;
  sort?: string;
}

/** Bilingual search: matches Hebrew or English queries against Hebrew and original-language text. */
export function matchesQuery(s: Scholarship, q: string): boolean {
  const hay = normalizeTerm(
    [s.name, s.nameOriginal, s.organization, s.description, s.descriptionOriginal, ...s.fieldsOfStudy, ...s.institutions, s.volunteerType, s.amountText]
      .filter(Boolean)
      .join(" "),
  );
  const words = normalizeTerm(q).split(" ").filter((w) => w.length > 1);
  if (!words.length) return true;
  // Every query word (or one of its synonyms / multi-word phrase synonyms) must appear.
  const phraseTerms = expandTerm(q);
  if (phraseTerms.some((t) => t.length > 2 && hay.includes(t))) return true;
  return words.every((w) => expandTerm(w).some((t) => hay.includes(t)));
}

export async function getScholarshipViews(userId: string, f: ScholarshipFilters = {}): Promise<{ views: ScholarshipView[]; profile: Profile }> {
  const [rows, apps, docs, profile] = await Promise.all([
    db.select().from(scholarships),
    db.select().from(applications).where(eq(applications.userId, userId)),
    db.select({ type: documents.type }).from(documents).where(eq(documents.userId, userId)),
    getProfile(userId),
  ]);
  const appBy = new Map(apps.map((a) => [a.scholarshipId, a]));
  const docTypes = new Set(docs.map((d) => d.type));
  const willing = profile.volunteerPreference === "yes";
  let views: ScholarshipView[] = rows.map((s) => {
    const eligibility = evaluateEligibility(s.criteria, profile);
    const amount = s.amountMax ?? s.amountMin;
    const ilsAmount = amount && s.currency === "ILS" ? amount : amount ? amount * 3.5 : null;
    return {
      s,
      eligibility,
      priority: priorityScore({ eligibility: eligibility.score, amount: ilsAmount, deadline: s.deadline, difficulty: s.difficulty, volunteerCategory: s.volunteerCategory, userWillingToVolunteer: willing }),
      application: appBy.get(s.id) ?? null,
      missingDocuments: effectiveFields(s)
        .filter((x) => x.type === "file" && x.required && x.documentType && !docTypes.has(x.documentType))
        .map((x) => DOCUMENT_TYPES[x.documentType!] ?? x.documentType!),
    };
  });
  views = views.filter((v) => {
    const s = v.s;
    if (!f.includeClosed && s.status === "closed" && !v.application) return false;
    if (f.q && !matchesQuery(s, f.q)) return false;
    if (f.minAmount && (s.amountMax ?? s.amountMin ?? 0) < f.minAmount) return false;
    if (f.maxDays !== undefined) {
      const d = daysUntil(s.deadline);
      if (d === null || d < 0 || d > f.maxDays) return false;
    }
    if (f.minScore && v.eligibility.score < f.minScore) return false;
    if (f.field && !(s.fieldsOfStudy.some((x) => termsMatch(x, f.field!)) || matchesQuery(s, f.field))) return false;
    if (f.institution && !(s.institutions.some((x) => termsMatch(x, f.institution!)) || matchesQuery(s, f.institution))) return false;
    if (f.volunteer && s.volunteerCategory !== f.volunteer) return false;
    if (f.appStatus) {
      if (f.appStatus === "none" ? v.application : v.application?.status !== f.appStatus) return false;
    }
    return true;
  });
  const sorters: Record<string, (a: ScholarshipView, b: ScholarshipView) => number> = {
    priority: (a, b) => b.priority - a.priority,
    score: (a, b) => b.eligibility.score - a.eligibility.score,
    amount: (a, b) => (b.s.amountMax ?? b.s.amountMin ?? 0) - (a.s.amountMax ?? a.s.amountMin ?? 0),
    deadline: (a, b) => (a.s.deadline ?? "9999").localeCompare(b.s.deadline ?? "9999"),
    new: (a, b) => b.s.discoveredAt.getTime() - a.s.discoveredAt.getTime(),
  };
  views.sort(sorters[f.sort ?? "priority"] ?? sorters.priority);
  return { views, profile };
}

export function amountForTotals(s: Scholarship): number {
  const a = s.amountMax ?? s.amountMin ?? 0;
  return s.currency === "ILS" ? a : 0;
}
