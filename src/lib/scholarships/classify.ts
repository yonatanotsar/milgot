// Volunteering classification. Conservative by design: a scholarship is only "none" when the source
// explicitly says no volunteering is required, and only "required" when the source mentions an obligation.
// Anything ambiguous or silent becomes "needs_verification" — we never guess.
import type { VolunteerCategory } from "../types";

export interface VolunteerClassification {
  category: VolunteerCategory;
  reasonHe: string;
  hours: number | null;
  type: string | null;
  remote: boolean | null;
  flexible: boolean | null;
  evidence: string[];
}

const NEGATIVE_PATTERNS: RegExp[] = [
  /(ללא|בלי|בלא)\s+(חובת\s+|שעות\s+)?(התנדבות|מחויבות\s+להתנדבות|פעילות\s+התנדבותית|מעורבות\s+חברתית)/,
  /(אין|לא\s+נדרשת?|לא\s+קיימת)\s+(חובת\s+|צורך\s+ב)?(התנדבות|מעורבות\s+חברתית|פעילות\s+קהילתית)/,
  /אינה\s+מותנית\s+ב(התנדבות|פעילות\s+חברתית|מעורבות\s+חברתית)/,
  /\bno\s+(volunteer(ing)?|community\s+service)\s+(is\s+)?(required|needed|obligation)/i,
  /\bwithout\s+(any\s+)?(volunteer(ing)?|community\s+service)\s+(requirement|obligation|commitment)/i,
  /\bdoes\s+not\s+require\s+(any\s+)?(volunteer(ing)?|community\s+service)/i,
];

const POSITIVE_PATTERNS: { re: RegExp; type: string }[] = [
  { re: /שעות\s+(התנדבות|פעילות|מעורבות)/, type: "שעות התנדבות" },
  { re: /(חובת|מחויבות\s+ל|מותנית\s+ב|בתמורה\s+ל)\s*(התנדבות|פעילות\s+חברתית|מעורבות\s+חברתית|פעילות\s+קהילתית)/, type: "התנדבות" },
  { re: /(התנדבות|פעילות\s+התנדבותית)\s+(בהיקף|של|במשך)/, type: "התנדבות" },
  { re: /(חונכות|חונך|חונכת|לחנוך)/, type: "חונכות" },
  { re: /(שיעורי\s+עזר|תגבור\s+לימודי|הוראה\s+ל|ללמד\s+)/, type: "סיוע לימודי / הוראה" },
  { re: /(פעילות|מעורבות)\s+(חברתית|קהילתית)\s+(נדרשת|חובה|בהיקף)/, type: "מעורבות קהילתית" },
  { re: /(פרויקט|מיזם)\s+(חברתי|קהילתי)/, type: "פרויקט חברתי" },
  { re: /\b(\d+)\s*(volunteer(ing)?|community\s+service)\s+hours\b/i, type: "volunteer hours" },
  { re: /\b(required|must|obligat\w+|commit\w*)\b[^.]{0,60}\b(volunteer(ing)?|community\s+service|mentor(ing)?|tutor(ing)?)\b/i, type: "volunteering" },
  { re: /\b(volunteer(ing)?|community\s+service|mentor(ing)?|tutor(ing)?)\b[^.]{0,40}\b(required|mandatory|obligation)\b/i, type: "volunteering" },
];

const HOURS_PATTERNS: RegExp[] = [
  /(\d{1,4})\s*שעות\s+(התנדבות|פעילות|מעורבות|חונכות)/,
  /(התנדבות|פעילות|חונכות)\s+(בהיקף\s+של\s+|של\s+)?(\d{1,4})\s*שעות/,
  /\b(\d{1,4})\s*(volunteer(ing)?|community\s+service|mentoring)\s+hours\b/i,
  /\b(\d{1,4})\s+hours\s+of\s+(volunteer(ing)?|community\s+service|mentoring)/i,
];

function snippet(text: string, idx: number, len: number) {
  const start = Math.max(0, idx - 40);
  return text.slice(start, Math.min(text.length, idx + len + 40)).replace(/\s+/g, " ").trim();
}

export function extractVolunteerHours(text: string): number | null {
  for (const re of HOURS_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      const num = m.slice(1).find((g) => g && /^\d+$/.test(g));
      if (num) return parseInt(num, 10);
    }
  }
  return null;
}

export function classifyVolunteering(text: string): VolunteerClassification {
  const evidence: string[] = [];
  let negative = false;
  for (const re of NEGATIVE_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      negative = true;
      evidence.push(snippet(text, m.index, m[0].length));
    }
  }
  const types = new Set<string>();
  let positive = false;
  for (const { re, type } of POSITIVE_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      // A positive hit that is inside a negative phrase ("ללא חובת התנדבות") is not a real obligation.
      const around = text.slice(Math.max(0, m.index - 25), m.index + m[0].length);
      if (/(ללא|בלי|בלא|אין|לא\s+נדרש|no\s|without|not\s+require)/i.test(around)) continue;
      positive = true;
      types.add(type);
      evidence.push(snippet(text, m.index, m[0].length));
    }
  }
  const hours = extractVolunteerHours(text);
  const remote = /(מרחוק|אונליין|מקוון|remote(ly)?|online)/i.test(text) && positive ? true : null;
  const flexible = /(גמיש|גמישות|בזמנך\s+החופשי|flexible)/i.test(text) && positive ? true : null;

  if (positive && negative) {
    return {
      category: "needs_verification",
      reasonHe: "המקור כולל גם אזכור של פטור מהתנדבות וגם דרישה לפעילות — נדרש אימות ידני מול הגורם המעניק.",
      hours,
      type: [...types].join(", ") || null,
      remote,
      flexible,
      evidence,
    };
  }
  // "4,240 ₪, or 6,360 ₪ in the track with 50 hours": the basic track has no obligation — volunteering is optional.
  const optional = /(או\s+[\d,.]+\s*(₪|ש"ח|שקלים)?\s*(במסלול\s+)?עם\s+\d+\s*שעות|במסלול\s+ה?(מורחב|מוגדל)[^.]{0,40}שעות|תוספת\s+(של\s+)?[\d,.]+\s*(₪|ש"ח)?\s*(למי\s+ש|תמורת|עבור)[^.]{0,30}(שעות|התנדבות|מעורבות))/.exec(text);
  if (positive && optional) {
    return {
      category: "none",
      reasonHe: `המקור מציין מסלול בסיסי ללא התנדבות; התנדבות${hours ? ` (${hours} שעות)` : ""} נדרשת רק במסלול מורחב לבחירתך: "${snippet(text, optional.index, optional[0].length)}".`,
      hours,
      type: [...types].join(", ") || null,
      remote,
      flexible: true,
      evidence: [...evidence, snippet(text, optional.index, optional[0].length)],
    };
  }
  if (positive) {
    return {
      category: "required",
      reasonHe: `המקור מציין מחויבות לפעילות: ${[...types].join(", ")}${hours ? ` (${hours} שעות)` : ""}.`,
      hours,
      type: [...types].join(", ") || null,
      remote,
      flexible,
      evidence,
    };
  }
  if (negative) {
    return {
      category: "none",
      reasonHe: "המקור מציין במפורש שאין חובת התנדבות.",
      hours: null,
      type: null,
      remote: null,
      flexible: null,
      evidence,
    };
  }
  return {
    category: "needs_verification",
    reasonHe: "המקור אינו מציין אם נדרשת התנדבות. לא סווג על סמך הנחה — נדרש אימות.",
    hours: null,
    type: null,
    remote: null,
    flexible: null,
    evidence,
  };
}

/** Normalises text so that AI-provided evidence quotes can be checked against the real source. */
export function normalizeForMatch(s: string) {
  return s
    .toLowerCase()
    .replace(/[֑-ׇ]/g, "") // Hebrew niqqud
    .replace(/["'״׳`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteAppearsIn(quote: string, source: string): boolean {
  const q = normalizeForMatch(quote);
  if (q.length < 8) return false;
  return normalizeForMatch(source).includes(q);
}
