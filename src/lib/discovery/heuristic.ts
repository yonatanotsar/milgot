// Rule-based extraction used when no AI is configured. Extracts only what literally appears in the page.
import { classifyVolunteering } from "../scholarships/classify";
import { parseIsraeliDate } from "../format";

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
