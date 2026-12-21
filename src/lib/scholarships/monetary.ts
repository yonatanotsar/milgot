// Is this listing a cash award (scholarship, grant, tuition funding), or something else listed alongside
// scholarships, such as a program waiting list, a course or a job? The app opens and submits applications
// by itself only when the text shows money; anything else is left for the user to look at.

export type MonetaryVerdict = "money" | "not_money" | "unknown";

export interface MonetaryInput {
  name: string;
  description?: string | null;
  amountMin?: number | null;
  amountMax?: number | null;
  amountText?: string | null;
}

/** Text of other listings that aggregator pages append ("מלגות דומות"): their amounts are not this one's. */
const RELATED_BLOCK = /(מלגות\s+דומות|עוד\s+מלגות\s+בנושא)[\s\S]*$/;

/** Clearly not a cash award wherever it appears: a waiting list, a venture program, an internship. */
const NOT_MONEY_STRONG =
  /(רשימת[\s-]*(ה)?המתנה|waiting\s*list|wait-?list|תוכנית\s*(ה)?יזמות|תכנית\s*(ה)?יזמות|אקסלרטור|accelerator|האקתון|hackathon|bootcamp|בוטקאמפ|internship|מחזור\s*(ה)?בא\s*של)/i;
/** Words real scholarship pages also use ("קורס", "סדנה"): they count only in the listing's own name. */
const NOT_MONEY_WEAK = /(מנטורינג|mentoring|קורס|סדנ(ה|ת|אות)|השמה|הכשר(ה|ות)|תוכנית\s*(ה)?ליווי|הצטרפו\s*ל)/i;

const AMOUNT = /(\d[\d,.]*\s*(₪|ש["״']?ח|שקל|nis|ils|\$|€|דולר|יורו|usd|eur)|(₪|\$|€)\s*\d)/i;
const FUNDING =
  /(מענק|מימון\s*(שכר\s*(ה)?לימוד|לימודים|ה?לימודי)|פטור\s*(מ|מן\s*)?שכר\s*(ה)?לימוד|החזר\s*שכר\s*(ה)?לימוד|תשלום\s*שכר\s*(ה)?לימוד|דמי\s*מחי(י)?ה|סיוע\s*כספי|שובר\s*(ל|ה)|voucher|מלגת\s*(קיום|מחיה)|tuition\s*(waiver|funding|grant)|stipend|cash\s*award|financial\s*aid)/i;
const NAMED_AWARD = /(מלג(ה|ות|ת)|מענק|scholarship|grant|fellowship|bursary|منحة)/i;

export function monetaryVerdict(s: MonetaryInput): { verdict: MonetaryVerdict; reasonHe: string } {
  const text = `${s.name}\n${(s.description ?? "").replace(RELATED_BLOCK, "")}`;
  const amount = (s.amountMin ?? 0) > 0 || (s.amountMax ?? 0) > 0 || /\d/.test(s.amountText ?? "") || AMOUNT.test(text);
  const funding = FUNDING.test(text);
  const strong = NOT_MONEY_STRONG.exec(text);
  const weakInName = NOT_MONEY_WEAK.exec(s.name);
  const notMoneyReason = (w: string) => ({ verdict: "not_money" as const, reasonHe: `לא מופיע סכום או מימון, והדף מתאר "${w.trim()}" — כנראה תוכנית ולא מלגה כספית` });
  if (amount || funding) return { verdict: "money", reasonHe: amount ? "בדף מופיע סכום כספי" : "בדף מופיע מימון או פטור משכר לימוד" };
  if (strong) return notMoneyReason(strong[0]);
  if (NAMED_AWARD.test(s.name)) return { verdict: "money", reasonHe: "מוצגת כמלגה, אך הסכום לא פורסם" };
  if (weakInName) return notMoneyReason(weakInName[0]);
  if (NAMED_AWARD.test(text)) return { verdict: "money", reasonHe: "מוצגת כמלגה, אך הסכום לא פורסם" };
  return { verdict: "unknown", reasonHe: "לא מופיע סכום או מימון, ולא ברור שמדובר במלגה כספית" };
}

export const isCashAward = (s: MonetaryInput) => monetaryVerdict(s).verdict === "money";
