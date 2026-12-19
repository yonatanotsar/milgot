// Rule-based extraction used when no AI is configured. Extracts only what literally appears in the page.
import { classifyVolunteering } from "../scholarships/classify";
import { parseIsraeliDate } from "../format";
import type { Criterion, DegreeLevel } from "../types";

export interface HeuristicResult {
  name: string;
  amount: number | null;
  currency: string;
  amountText: string | null;
  deadline: string | null;
  requiredDocuments: string[];
  language: "he" | "en";
}

const DOC_KEYWORDS: [RegExp, string][] = [
  [/גיליון\s+ציונים|transcript/i, "transcript"],
  [/תעודת\s+בגרות|ציוני\s+בגרות|matriculation\s+certificate/i, "bagrut_certificate"],
  [/(ציון|אישור|תוצאות)\s+(ה)?(מבחן\s+ה)?פסיכומטרי|psychometric\s+(test\s+)?(score|results)/i, "psychometric_score"],
  [/אישור\s+לימודים|proof\s+of\s+enrollment|student\s+status/i, "student_confirmation"],
  [/צילום\s+תעודת\s+זהות|ספח|copy\s+of\s+id/i, "id_card"],
  [/אישור\s+(ניהול\s+)?חשבון\s+בנק|bank\s+account\s+confirmation/i, "bank_confirmation"],
  [/תעודת\s+שחרור|אישור\s+שירות|military\s+service\s+certificate/i, "military_confirmation"],
  [/תלושי\s+שכר|אישור\s+הכנסות|שומה|proof\s+of\s+income/i, "income_documents"],
  [/מכתב(י)?\s+המלצה|recommendation\s+letter/i, "recommendation_letter"],
  [/קורות\s+חיים|\bcv\b|résumé|resume/i, "cv"],
];

export function heuristicExtract(title: string, text: string): HeuristicResult {
  const language = (text.match(/[֐-׿]/g)?.length ?? 0) > (text.match(/[a-z]/gi)?.length ?? 0) / 3 ? "he" : "en";
  let amount: number | null = null;
  let currency = "ILS";
  let amountText: string | null = null;
  const ils = /(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(₪|ש["״]ח|שקלים|ש"ח|NIS|ILS)/.exec(text) ?? /(₪)\s*(\d{1,3}(?:,\d{3})+|\d{3,6})/.exec(text);
  const usd = /\$\s?(\d{1,3}(?:,\d{3})+|\d{3,6})|(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(USD|dollars)/i.exec(text);
  if (ils) {
    const num = ils.slice(1).find((g) => g && /\d/.test(g))!;
    amount = parseInt(num.replace(/,/g, ""), 10);
    amountText = ils[0];
  } else if (usd) {
    const num = usd.slice(1).find((g) => g && /\d/.test(g))!;
    amount = parseInt(num.replace(/,/g, ""), 10);
    currency = "USD";
    amountText = usd[0];
  }
  let deadline: string | null = null;
  // The first deadline-like date wins (pages often list related scholarships further down). Two-digit years are 20YY.
  const DATE = String.raw`[^\d]{0,25}(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?!\d)`;
  const dl =
    new RegExp(String.raw`(מועד\s+(?:ה)?אחרון|תאריך\s+אחרון|סגירה|נסגרת|deadline)` + DATE, "i").exec(text) ??
    new RegExp(String.raw`(עד\s+(?:לתאריך|ליום)?|until|by)` + DATE, "i").exec(text);
  if (dl) deadline = parseIsraeliDate(`${dl[2]}/${dl[3]}/${dl[4].length === 2 ? `20${dl[4]}` : dl[4]}`);
  const requiredDocuments = DOC_KEYWORDS.filter(([re]) => re.test(text)).map(([, t]) => t);
  return { name: title || "מלגה ללא כותרת", amount, currency, amountText, deadline, requiredDocuments, language };
}

export { classifyVolunteering };

// ---------- Structured pages (aggregators such as Grantly list conditions as <li> items) ----------


const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function clean(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/\s+/g, " ")
    .trim();
}

const DEGREE_WORDS: [RegExp, DegreeLevel][] = [
  [/מכינה|קדם\s*אקדמ/, "pre_academic"],
  [/הנדסאי|טכנאי/, "practical_engineer"],
  [/תואר\s+ראשון|ב\.?\s?א\b|bachelor/i, "bachelor"],
  [/תואר\s+שני|מוסמך|master/i, "master"],
  [/דוקטורט|תואר\s+שלישי|phd/i, "phd"],
];

const COUNTRY_SYNONYMS: [RegExp, string[]][] = [
  [/ארה"ב|ארצות\s+הברית|אמריק|\bUSA?\b|United\s+States/i, ['ארה"ב', "ארצות הברית", "אמריקאית", "USA", "United States"]],
  [/קנד/i, ["קנדה", "קנדית", "Canada"]],
  [/בריט|אנגל|UK\b/i, ["בריטניה", "בריטית", "UK"]],
  [/צרפ/i, ["צרפת", "צרפתית", "France"]],
  [/ישראל/i, ["ישראל", "ישראלית"]],
];

const list = (s: string) => s.split(/\s*(?:,|\bאו\b|\/)\s*/).map((x) => x.trim()).filter(Boolean);

/** Turns one written condition into a criterion the app can check; anything else stays as text to confirm. */
export function conditionToCriterion(text: string): Criterion {
  const t = text.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(?:מוסד(?:\s+לימודים)?|מוסדות)\s*:\s*(.+)$/.exec(t))) return { kind: "institution", values: list(m[1]), required: true };
  if ((m = /^(?:תחום|תחומי\s+לימוד|חוג)\s*:\s*(.+)$/.exec(t))) return { kind: "field_of_study", values: list(m[1]), required: true };
  if ((m = /^רמת\s+לימודים\s*:\s*(.+)$/.exec(t))) {
    const values = DEGREE_WORDS.filter(([re]) => re.test(m![1])).map(([, d]) => d);
    if (values.length) return { kind: "degree", values, required: true };
  }
  if ((m = /^עיר\s+מגורים\s*:\s*(.+)$/.exec(t))) return { kind: "residence_city", values: list(m[1]), required: true };
  if ((m = /^שנת\s+לימודים\s*:\s*([\d,\s]+)$/.exec(t))) {
    const values = m[1].split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => n > 0 && n < 10);
    if (values.length) return { kind: "academic_year", values, required: true };
  }
  if ((m = /^ממוצע\s+מינימלי\s*:\s*(\d{2,3})$/.exec(t))) return { kind: "min_gpa", value: +m[1], required: true };
  if ((m = /^גיל\s*:\s*עד\s+(\d{2})/.exec(t))) return { kind: "max_age", value: +m[1], required: true };
  if ((m = /^גיל\s*:\s*(\d{2})\s*(?:ומעלה|\+)/.exec(t))) return { kind: "min_age", value: +m[1], required: true };
  if ((m = /^(?:אזרחי|אזרחות|בעלי\s+אזרחות)\s+(.{2,40})$/.exec(t))) {
    const country = COUNTRY_SYNONYMS.find(([re]) => re.test(m![1]));
    return { kind: "citizenship", values: country ? country[1] : [m[1]], required: true, labelHe: t };
  }
  return { kind: "text", text: t, required: true };
}

/** Conditions listed under an eligibility heading ("תנאי סף", "תנאי זכאות", "Eligibility"). */
export function criteriaFromHtml(html: string): Criterion[] {
  const out: Criterion[] = [];
  const re = /<h[2-4][^>]*>\s*(?:תנאי\s+סף|תנאי\s+(?:ה)?זכאות|מי\s+זכאי|eligibility(?:\s+criteria)?|requirements)\s*<\/h[2-4]>\s*(?:<[^>]+>\s*)*?<ul[^>]*>([\s\S]*?)<\/ul>/gi;
  for (const m of html.matchAll(re)) {
    for (const li of m[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
      const t = clean(li[1]);
      if (t && t.length < 300) out.push(conditionToCriterion(t));
    }
  }
  return out;
}

/** The scholarship's own page, when the page links to it ("לעמוד הרשמי", "לאתר המלגה", "official website"). */
export function officialLink(html: string, pageUrl: string): string | null {
  const base = new URL(pageUrl);
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = clean(m[2]);
    if (!/(לעמוד|לאתר|העמוד|האתר)\s+(ה)?(רשמי|המלגה|הקרן)|להגשת\s+מועמדות|להרשמה|טופס\s+ההגשה|official\s+(page|website|site)|apply\s+(now|here)/i.test(text)) continue;
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&"), base);
      if (/^https?:$/.test(u.protocol) && u.hostname !== base.hostname) return u.href;
    } catch {}
  }
  return null;
}
