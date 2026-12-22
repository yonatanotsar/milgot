// Free-text eligibility conditions ("יוצאי אתיופיה", "מיועדת ל: חייל משוחרר, חייל בודד", "לפחות 21 ימי מילואים")
// checked against the user's own answers in the profile.
//
// Conservative by design, because applications may be submitted on the strength of this:
//  - "met" only from an explicit "yes" (or a stored fact) in the profile, and only when the condition says
//    nothing more than that fact (a qualifier such as "עם 60 חודשי שירות" keeps it for the user to confirm);
//  - "unmet" when the profile clearly rules it out;
//  - otherwise null: the user confirms it themselves.
import { ageFrom, type Profile } from "../profile";
import { broaderMatch, termsMatch } from "./synonyms";

export type Verdict = boolean | null;

const yn = (v: string | undefined): Verdict => (v === "yes" ? true : v === "no" ? false : null);
const inGroups = (p: Profile, g: string) => (p.populationGroups ?? "").split(",").includes(g);
/** Yes/no answer, where membership in the older multi-select also counts as yes. */
const answer = (p: Profile, key: string, group?: string): Verdict => (group && inGroups(p, group) ? true : yn(p[key]));

const HEB_YEAR: Record<string, number> = { "א": 1, "ב": 2, "ג": 3, "ד": 4, "ה": 5, "ו": 6 };
const WORD_YEAR: Record<string, number> = { "ראשונה": 1, "שנייה": 2, "שניה": 2, "שלישית": 3, "רביעית": 4, "חמישית": 5 };
const WORD_NUM: Record<string, number> = { "שנה": 1, "שנתיים": 2, "שלוש": 3, "ארבע": 4, "חמש": 5, "שש": 6, "שבע": 7, "שמונה": 8, "תשע": 9, "עשר": 10 };

function servedInArmy(p: Profile): Verdict {
  if (!p.serviceType) return null;
  return ["combat", "combat_support", "regular", "reserve"].includes(p.serviceType) ? true : false;
}

function isReservist(p: Profile): Verdict {
  const v = yn(p.activeReservist);
  if (v !== null) return v;
  if (p.serviceType === "reserve") return true;
  const d = Number(p.reserveDaysLastYear);
  return p.reserveDaysLastYear !== undefined && p.reserveDaysLastYear !== "" && Number.isFinite(d) ? d > 0 : null;
}

function studiesInIsrael(p: Profile): Verdict {
  if (p.country) return /ישראל|israel/i.test(p.country);
  return p.institution ? true : null;
}

/** Units that scholarship funds name, with the wider frameworks they belong to (Egoz is in the Commando Brigade). */
const UNITS: [string, RegExp][] = [
  ["egoz", /אגוז/],
  ["maglan", /מגלן/],
  ["duvdevan", /דובדבן/],
  ["rimon", /רימון/],
  ["commando", /חטיבת\s+(?:ה)?קומנדו|יחידות\s+(?:ה)?קומנדו|חטיבת\s+עוז/],
  ["shaldag", /שלדג/],
  ["matkal", /סיירת\s+מטכ["״]?ל|סיירת\s+מטכל/],
  ["shayetet", /שייטת(?:\s*13)?/],
  ["navy", /חיל\s+(?:ה)?ים|זרוע\s+(?:ה)?ים/],
  ["yahalom", /יהל["״]?ם/],
  ["oketz", /עוקץ/],
  ["givati_recon", /סיירת\s+גבעתי|עמותת\s+השועל/],
  ["golani_recon", /סיירת\s+גולני|עורב\s+גולני|פלחה["״]?ן/],
  ["golani", /גולני/],
  ["8200", /8200|היחידה\s+הטכנולוגית|יחידה\s+81\b|81\s+של\s+אמ["״]?ן/],
  ["paratroopers", /צנחנים/],
];
const UNIT_RE = new RegExp(UNITS.map(([, re]) => re.source).join("|"));
const WIDER: Record<string, string[]> = { egoz: ["commando"], maglan: ["commando"], duvdevan: ["commando"], rimon: ["commando"], shayetet: ["navy"], golani_recon: ["golani"] };

function unitsIn(text: string): Set<string> {
  return new Set(UNITS.filter(([, re]) => re.test(text)).map(([k]) => k));
}

function unitVerdict(p: Profile, clause: string): Verdict {
  if (!p.militaryUnit?.trim()) return null;
  const mine = unitsIn(p.militaryUnit);
  for (const k of [...mine]) for (const w of WIDER[k] ?? []) mine.add(w);
  if (!mine.size) return null; // a unit the app does not know: the user confirms
  const named = unitsIn(clause);
  if (![...named].some((k) => mine.has(k))) return false;
  // "חברי העמותה", "60 חודשי שירות לפחות": the unit fits, the rest is for the user to confirm.
  return /חברי|חבר\s|עמית|לפחות|\d{2}/.test(clause.replace(/8200|13|81/g, "")) ? null : true;
}

interface Detector {
  re: RegExp;
  test: (p: Profile, clause: string, m: RegExpExecArray) => Verdict;
  /** When true, a "yes" also counts if the clause carries extra qualifiers (the test already handles them). */
  exact?: boolean;
  /** Reads the whole condition, before it is split into alternatives (its own wording contains "או"). */
  whole?: boolean;
}

// Order matters: the first detector that matches a clause decides it.
const DETECTORS: Detector[] = [
  { re: /פתוחה\s+לכל|לכל\s+הסטודנטים/, test: () => true, exact: true },
  // Grantly's structured lines, when stored as text.
  {
    re: /^עיר\s+מגורים\s*:\s*(.+)$/,
    test: (p, _c, m) => (p.city ? m[1].split(/\s*(?:,|\sאו\s)\s*/).some((x) => termsMatch(x, p.city!)) : null),
    exact: true,
  },
  {
    re: /^שנת\s+לימודים\s*:\s*([\d,\s]+)$/,
    test: (p, _c, m) => {
      const y = Number(p.academicYear);
      return y ? m[1].split(/[,\s]+/).filter(Boolean).map(Number).includes(y) : null;
    },
    exact: true,
  },
  { re: /^ממוצע\s+מינימלי\s*:\s*(\d{2,3})$/, test: (p, _c, m) => (p.gpa ? Number(p.gpa) >= Number(m[1]) : null), exact: true },
  // Relatives: the questionnaire asks about bereaved families and families of hostages; other relatives are unknown.
  { re: /(אח\s+או\s+אחות\s+של|בני\s+משפחה\s+של|בני\s+משפחות)\s.{0,15}(חלל|שכול|נספ)/, test: (p) => (yn(p.bereavedFamily) === false ? false : null), whole: true },
  { re: /(בני\s+משפחה\s+של|קרובי|משפחות)\s.{0,10}חטופ/, test: (p) => (yn(p.october7Affected) === false ? false : null), whole: true },
  { re: /(ילדי|בני\s+משפחה\s+של|אח\s+או\s+אחות\s+של|הורה\s+עובד)/, test: () => null, whole: true },
  // Before enlisting (the academic reserve, pre-army tracks).
  { re: /לפני\s+(ה)?גיוס|טרם\s+(ה)?גיוס|לפני\s+השירות/, test: (p) => (p.serviceType ? p.serviceType === "not_yet" : null) },
  { re: /נכי\s+צה|נכה\s+צה|נפגע(י)?\s+פעולות\s+איבה|נכי\s+פעולות/, test: (p) => yn(p.idfDisabled) },
  { re: /שכול|חללי|יתומ|אלמנות/, test: (p) => yn(p.bereavedFamily) },
  { re: /חטופ|נובה|7\s*באוקטובר|עוטף|קיבוצי\s+הדרום/, test: (p) => (yn(p.october7Affected) === false ? false : null) },
  { re: /אתיופ/, test: (p) => answer(p, "ethiopianOrigin", "ethiopian_origin") },
  { re: /חרד/, test: (p) => answer(p, "harediBackground", "haredi") },
  {
    re: /ערבי|ערבים|דרוז|בדוא|צ'?רקס|מיעוטים/,
    test: (p) => (inGroups(p, "arab") || inGroups(p, "druze") || inGroups(p, "bedouin") ? true : yn(p.minorityCommunity)),
  },
  { re: /עול(ה|ים|ות)\s+חדש|^עולים$|^עולה$|עלייה\s+מ/, test: (p) => answer(p, "newImmigrant", "new_immigrant") },
  { re: /בודד/, test: (p) => answer(p, "loneSoldier", "lone_soldier") },
  { re: /חד[-\s]הור|הורה\s+יחיד|יחידני|אם\s+חד/, test: (p) => answer(p, "singleParent", "single_parent") },
  { re: /מוגבלות|לקו(ת|יי)\s|לקות|עיוור|שיתוק|נכות/, test: (p) => answer(p, "disability", "disability") },
  { re: /מילואים|שמ"?פ/, test: (p) => isReservist(p) },
  { re: /ספורטא|נבחרת|טריאתלון/, test: (p) => (yn(p.competitiveAthlete) === false ? false : null) },
  { re: /דור\s+ראשון/, test: (p) => yn(p.firstGeneration) },
  {
    re: /סוציו|מצב\s+כלכלי|נזקק|צורך\s+כלכלי|אמצעים\s+מצומצמים|קושי\s+כלכלי|קשיים\s+כלכליים/,
    test: (p) => (p.socioeconomicStatus === "low" ? true : p.socioeconomicStatus === "high" ? false : null),
    exact: true,
  },
  { re: /התחייבות\s+להתנדבות/, test: (p) => (p.volunteerPreference === "yes" ? true : p.volunteerPreference === "no" ? false : null), exact: true },
  // Women / men only.
  { re: /(^|\s)(נשים|לנשים|סטודנטיות|אימהות|בנות)(\s|$)/, test: (p, c) => (/גברים/.test(c) ? null : p.gender ? p.gender === "female" : null) },
  { re: /(^|\s)גברים(\s|$)/, test: (p, c) => (/נשים/.test(c) ? null : p.gender ? p.gender === "male" : null) },
  // Military service.
  // Unit associations ("בוגרי יחידת שלדג", "בוגרי סיירת גולני (סיירת, עורב או פלחה"ן)"): checked against the unit in the profile.
  { re: UNIT_RE, test: (p, c) => unitVerdict(p, c), whole: true },
  { re: /לוחמ|לוחם|קרבי|תעודת\s+לוחם/, test: (p) => (p.serviceType ? p.serviceType === "combat" : null) },
  { re: /תומכ(י)?\s+לחימה|תומך\s+לחימה/, test: (p) => (p.serviceType ? ["combat", "combat_support"].includes(p.serviceType) : null) },
  { re: /שירות\s+לאומי|שירות\s+אזרחי/, test: (p) => (p.serviceType ? p.serviceType === "national_service" : null) },
  { re: /חייל(ים|ת|ות)?\s+משוחרר|שירות\s+צבאי|שירות\s+חובה/, test: (p) => servedInArmy(p) },
  { re: /עתוד/, test: () => null },
  { re: /פטור\s+(רפואי|משירות)/, test: (p) => (p.serviceType ? p.serviceType === "exempt" : null) },
  // Where one lives.
  {
    re: /מועצה\s+(?:ה)?אזורית\s+([^\s,(]+(?:\s[^\s,(]+)?)/,
    test: (p, _c, m) => {
      if (p.regionalCouncil && termsMatch(m[1], p.regionalCouncil)) return true;
      return yn(p.livesInRegionalCouncil) === false ? false : null;
    },
  },
  {
    re: /מועצה\s+(?:ה)?מקומית\s+([^\s,(]+(?:[\s-][^\s,(]+)?)/,
    test: (p, _c, m) => (p.city ? termsMatch(m[1], p.city) : null),
  },
  {
    re: /פריפריה|עדיפות\s+לאומית|קו\s+העימות/,
    test: (p, c) => (/מוסד|לימודים\s+ב/.test(c) ? null : yn(p.residesInPeriphery) === false ? false : null),
  },
  {
    re: /(?:תושב(?:י|ת|ים|ות)?|מתגורר(?:ים|ות)?\s+ב|מגורים\s+ב)\s*(?:העיר\s+)?([^,(]{2,40})/,
    test: (p, _c, m) => {
      const place = m[1].replace(/\s+(?:רבתי|והסביבה|ו?הקריות).*$/, "").trim();
      if (/ישראל/.test(place)) return studiesInIsrael(p);
      if (!p.city) return null;
      return termsMatch(place, p.city) ? true : false;
    },
  },
  // Studying abroad (the user studies in Israel).
  {
    re: /(?:לימוד|לומד|ללמוד|תואר|סמסטר|מחקר|במוסד|באוניברסיטה|קורסי)[^,]*?\sב(גרמניה|סין|הונגריה|סלובקיה|דנמרק|הודו|איטליה|קרואטיה|בריטניה|ארה"ב|ארצות\s+הברית|חו"ל|חוץ\s+לארץ|ויסקונסין|דלאוור|קנדה|צרפת)/,
    test: (p) => (studiesInIsrael(p) ? false : null),
    exact: true,
  },
  // A named institution.
  {
    re: /(?:לימודים|סטודנטים|לומד(?:ים|ות)?|הלומדים)\s+ב(?:מכללה|מכללת|אוניברסיטת|מרכז\s+האקדמי|קמפוס|מסלול)\s*([^,(]{2,50})/,
    test: (p, _c, m) => (p.institution ? termsMatch(m[1], p.institution) : null),
  },
  {
    re: /(?:במוסד\s+אקדמי\s+מחקרי|באוניברסיטה(?!\s+ב))/,
    test: (p) => (p.institution ? /אוניברסיט|טכניון|ויצמן/.test(p.institution) || null : null),
  },
  // Academic year written in words ("משנה ב' ומעלה", "שנה ג' ואילך").
  {
    re: /(?:משנה|שנה|שנת)\s+([א-ו])['׳]\s*(?:ומעלה|ואילך)?/,
    test: (p, c, m) => {
      const y = Number(p.academicYear);
      if (!y) return null;
      const n = HEB_YEAR[m[1]];
      return /ומעלה|ואילך|משנה/.test(c) ? y >= n : y === n;
    },
    exact: true,
  },
  // Academic year spelled out ("שנה שלישית ואילך").
  {
    re: /(?:משנה|שנה|שנת)\s+(ראשונה|שנייה|שניה|שלישית|רביעית|חמישית)\s*(?:ומעלה|ואילך|והלאה)?/,
    test: (p, c, m) => {
      const y = Number(p.academicYear);
      if (!y) return null;
      const n = WORD_YEAR[m[1]];
      return /ומעלה|ואילך|והלאה|משנה/.test(c) ? y >= n : y === n;
    },
    exact: true,
  },
  // Time since discharge ("עד שלוש שנים מהשחרור משירות סדיר", "עד 5 שנים מתום השירות").
  {
    re: /עד\s+(\d+|שנה|שנתיים|שלוש|ארבע|חמש|שש|שבע|שמונה|תשע|עשר)\s*(?:שנים)?\s+מ(?:תום\s+|סיום\s+)?(?:ה)?(?:שחרור|שירות)/,
    test: (p, c, m) => {
      if (!p.dischargeDate) return null;
      const limit = /^\d+$/.test(m[1]) ? Number(m[1]) : WORD_NUM[m[1]];
      const years = (Date.now() - new Date(p.dischargeDate).getTime()) / (365.25 * 86400_000);
      if (!Number.isFinite(years) || !limit) return null;
      // "או עד 10 שנים למשרתי מילואים" and similar alternatives are left for the user.
      return years <= limit ? true : /או\s+עד/.test(c) ? null : false;
    },
    exact: true,
    whole: true,
  },
  // A list of fields of study ("תחום לימודים מרשימת הקרן: הנדסה, מחשבים, מתמטיקה").
  {
    re: /^תחום\s+(?:ה)?לימודים(?:\s+מרשימת\s+\S+)?\s*:\s*(.+)$/,
    test: (p, _c, m) => {
      if (!p.fieldOfStudy) return null;
      const items = m[1].split(/\s*(?:,|\sאו\s|\sו(?=\S))\s*/).filter((x) => x.trim().length > 1);
      return items.some((x) => termsMatch(x, p.fieldOfStudy!) || broaderMatch(x, p.fieldOfStudy!));
    },
    exact: true,
    whole: true,
  },
  // Score thresholds.
  { re: /ממוצע\s+בגרות\s+(\d{2,3})\s*ומעלה/, test: (p, _c, m) => (p.bagrutAverage ? Number(p.bagrutAverage) >= Number(m[1]) : null), exact: true },
  { re: /פסיכומטרי\s+(\d{3})\s*ומעלה/, test: (p, _c, m) => (p.psychometricScore ? Number(p.psychometricScore) >= Number(m[1]) : null), exact: true },
  // Age written as text.
  {
    re: /(?:גיל|בגילאי|בני)\s*:?\s*(\d{2})\s*(?:עד|-|–)\s*(\d{2})/,
    test: (p, _c, m) => {
      const age = ageFrom(p.dateOfBirth);
      return age === null ? null : age >= Number(m[1]) && age <= Number(m[2]);
    },
    exact: true,
  },
  {
    re: /גיל\s*:?\s*מ-?\s*(\d{2})/,
    test: (p, _c, m) => {
      const age = ageFrom(p.dateOfBirth);
      return age === null ? null : age >= Number(m[1]);
    },
    exact: true,
  },
  { re: /(?:עד\s+גיל|גיל\s*:?\s*עד)\s*(\d{2})/, test: (p, _c, m) => {
      const age = ageFrom(p.dateOfBirth);
      return age === null ? null : age <= Number(m[1]);
    }, exact: true },
  // A subject of study written as text ("לימודי הוראה", "לימודי אדריכלות").
  {
    re: /^לימודי\s+(.{2,40})$/,
    test: (p, _c, m) => {
      if (!p.fieldOfStudy) return null;
      const items = m[1].split(/\s*(?:,|\sאו\s|\sו(?=[א-ת]))\s*/).filter(Boolean);
      return items.some((x) => termsMatch(x, p.fieldOfStudy!)) ? true : false;
    },
  },
];

/** Words that add a requirement beyond the fact a detector knows about (then a "yes" is not enough). */
const QUALIFIER = /\d|עם\s|בעלי|לפחות|מעל|ומעלה|יותר\s+מ|לא\s+קיבלו|חברי|חבר\s|עמית|במסגרת|בתוכנית|שבהם|הזכאים|זכאות\s+מאושרת|תעודת\s+(?!לוחם)/;

/** One clause: the first matching detector decides. */
export function clauseVerdict(clause: string, p: Profile): Verdict {
  const c = clause.trim();
  if (!c) return null;
  for (const d of DETECTORS) {
    const m = d.re.exec(c);
    if (!m) continue;
    const v = d.test(p, c, m);
    if (v === true && !d.exact && QUALIFIER.test(c)) return null;
    return v;
  }
  return fieldList(c, p);
}

/** "מדעים, טכנולוגיה, הנדסה או מתמטיקה (לא רפואה)": a short list of subjects that includes the user's. */
function fieldList(c: string, p: Profile): Verdict {
  if (!p.fieldOfStudy || /הסבת|הוראת|תעודת|הכשרה/.test(c)) return null;
  const items = c.replace(/\(.*?\)/g, "").split(/\s*(?:,|\sאו\s)\s*/).map((x) => x.trim()).filter(Boolean);
  if (items.length < 2 || items.some((x) => x.split(/\s+/).length > 4)) return null;
  return items.some((x) => termsMatch(x, p.fieldOfStudy!)) ? true : null;
}

function splitTopLevel(text: string): string[] {
  // Parenthetical remarks qualify a clause; they are not alternatives of their own.
  const bare = text.replace(/\([^)]*\)/g, (s) => s.replace(/,|\sאו\s/g, " "));
  return bare.split(/\s*(?:,|;|\sאו\s|\s\/\s)\s*/).map((x) => x.trim()).filter(Boolean);
}

/**
 * A written condition, checked against the profile.
 *  - "מיועדת ל: A, B, C" and lists joined with "או" are alternatives: one "yes" is enough, all "no" rules it out.
 *  - Anything else is a single requirement.
 */
export function textConditionVerdict(text: string, p: Profile): Verdict {
  const t = text.trim();
  const audience = /^מיועדת\s+ל\s*:?\s*(.+)$/.exec(t);
  const body = audience ? audience[1] : t;
  for (const d of DETECTORS) {
    const m = d.whole ? d.re.exec(body) : null;
    if (m) return d.test(p, body, m);
  }
  const whole = clauseVerdict(body, p);
  const isList = !!audience || /\sאו\s/.test(body.replace(/\([^)]*\)/g, ""));
  if (!isList) return whole;
  // Short fragments that name nothing ("הוא או אחד מהוריו…") are not alternatives of their own.
  const parts = splitTopLevel(body).filter((x) => x.split(/\s+/).length > 2 || DETECTORS.some((d) => d.re.test(x)));
  if (parts.length < 2) return whole;
  const verdicts = parts.map((x) => clauseVerdict(x, p));
  if (verdicts.some((v) => v === true)) return true;
  if (verdicts.every((v) => v === false)) return false;
  return null;
}
