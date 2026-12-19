// Eligibility matching: compares structured scholarship criteria with the user's profile.
// Every criterion yields met / unmet / unknown (profile lacks data) / verify (cannot be checked automatically).
// The score is an estimate, never a guarantee.
import type { Criterion, CriterionResult, EligibilityResult, PopulationGroup, ServiceType } from "../types";
import { CRITERION_KIND, DEGREES, POPULATION_GROUPS, SERVICE_TYPES } from "../i18n/he";
import { ageFrom, type Profile } from "../profile";
import { termsMatch } from "./synonyms";
import { textConditionVerdict } from "./conditions";
import { daysUntil, formatMoney } from "../format";

function list(values: string[]) {
  return values.join(" / ");
}

export function describeCriterion(c: Criterion): string {
  if (c.labelHe) return c.labelHe;
  switch (c.kind) {
    case "field_of_study":
      return `לימודים בתחום: ${list(c.values)}`;
    case "institution":
      return `לימודים במוסד: ${list(c.values)}`;
    case "degree":
      return `סוג תואר: ${list(c.values.map((v) => DEGREES[v] ?? v))}`;
    case "academic_year":
      return `שנת לימודים: ${list(c.values.map(String))}`;
    case "min_gpa":
      return `ממוצע ציונים של ${c.value} לפחות`;
    case "military_service":
      return `שירות: ${list(c.values.map((v) => SERVICE_TYPES[v] ?? v))}`;
    case "discharged_within_years":
      return `שחרור משירות ב־${c.value} השנים האחרונות`;
    case "residence_city":
      return `מגורים ב: ${list(c.values)}`;
    case "periphery":
      return "מגורים בפריפריה";
    case "citizenship":
      return `אזרחות: ${list(c.values)}`;
    case "min_age":
      return `גיל ${c.value} ומעלה`;
    case "max_age":
      return `גיל ${c.value} לכל היותר`;
    case "financial_need":
      return "מצב כלכלי המצדיק סיוע";
    case "max_income_per_capita":
      return `הכנסה לנפש של עד ${formatMoney(c.value)} בחודש`;
    case "first_generation":
      return "דור ראשון להשכלה גבוהה";
    case "population":
      return `השתייכות ל: ${list(c.values.map((v) => POPULATION_GROUPS[v] ?? v))}`;
    case "text":
      return c.text;
  }
}

function r(c: Criterion, outcome: CriterionResult["outcome"], explanationHe: string): CriterionResult {
  return { criterion: c, outcome, explanationHe };
}

export function evaluateCriterion(c: Criterion, p: Profile, now = new Date()): CriterionResult {
  const label = describeCriterion(c);
  const missing = (field: string) => r(c, "unknown", `${label} — חסר בפרופיל: ${field}`);
  switch (c.kind) {
    case "field_of_study": {
      if (!p.fieldOfStudy) return missing("תחום לימודים");
      const ok = c.values.some((v) => termsMatch(v, p.fieldOfStudy));
      return ok
        ? r(c, "met", `תחום הלימודים שלך (${p.fieldOfStudy}) מתאים`)
        : r(c, "unmet", `המלגה מיועדת ל${list(c.values)}, ותחום הלימודים שלך הוא ${p.fieldOfStudy}`);
    }
    case "institution": {
      if (!p.institution) return missing("מוסד לימודים");
      const ok = c.values.some((v) => termsMatch(v, p.institution));
      return ok
        ? r(c, "met", `מוסד הלימודים שלך (${p.institution}) מתאים`)
        : r(c, "unmet", `המלגה מיועדת לסטודנטים ב${list(c.values)}`);
    }
    case "degree": {
      if (!p.degree) return missing("סוג תואר");
      return c.values.includes(p.degree as never)
        ? r(c, "met", `סוג התואר שלך (${DEGREES[p.degree as keyof typeof DEGREES] ?? p.degree}) מתאים`)
        : r(c, "unmet", `המלגה מיועדת ל${list(c.values.map((v) => DEGREES[v]))}`);
    }
    case "academic_year": {
      const y = parseInt(p.academicYear ?? "", 10);
      if (!y) return missing("שנת לימודים");
      return c.values.includes(y)
        ? r(c, "met", `שנת הלימודים שלך (${y}) מתאימה`)
        : r(c, "unmet", `המלגה מיועדת לשנים ${list(c.values.map(String))}, ואת/ה בשנה ${y}`);
    }
    case "min_gpa": {
      const g = parseFloat(p.gpa ?? "");
      if (isNaN(g)) {
        if (p.academicYear === "1" || p.academicYear === "0") {
          const alt = [p.bagrutAverage && `ממוצע בגרות ${p.bagrutAverage}`, p.psychometricScore && `פסיכומטרי ${p.psychometricScore}`].filter(Boolean).join(", ");
          return r(c, "verify", `נדרש ממוצע ${c.value} לפחות. בשנה א' עדיין אין ממוצע אקדמי — יש לבדוק בתקנון אם מתחשבים בבגרות או בפסיכומטרי${alt ? ` (שלך: ${alt})` : ""}`);
        }
        return missing("ממוצע ציונים");
      }
      return g >= c.value
        ? r(c, "met", `הממוצע שלך (${g}) עומד בדרישת המינימום (${c.value})`)
        : r(c, "unmet", `הממוצע שלך (${g}) נמוך מהנדרש (${c.value})`);
    }
    case "military_service": {
      if (!p.serviceType) return missing("סוג שירות");
      const st = p.serviceType as ServiceType;
      // Combat and combat-support veterans also completed regular service.
      const implied: ServiceType[] = st === "combat" || st === "combat_support" ? [st, "regular"] : [st];
      return c.values.some((v) => implied.includes(v))
        ? r(c, "met", `סוג השירות שלך (${SERVICE_TYPES[st]}) עומד בדרישה`)
        : r(c, "unmet", `נדרש: ${list(c.values.map((v) => SERVICE_TYPES[v]))}; בפרופיל: ${SERVICE_TYPES[st] ?? st}`);
    }
    case "discharged_within_years": {
      if (!p.dischargeDate) return missing("תאריך שחרור");
      const d = new Date(p.dischargeDate);
      const years = (now.getTime() - d.getTime()) / (365.25 * 86_400_000);
      return years <= c.value && years >= 0
        ? r(c, "met", `השתחררת לפני ${years.toFixed(1)} שנים — בתוך הטווח`)
        : r(c, "unmet", `השתחררת לפני ${years.toFixed(1)} שנים, והמלגה מיועדת למי שהשתחרר ב־${c.value} השנים האחרונות`);
    }
    case "residence_city": {
      if (!p.city) return missing("עיר מגורים");
      return c.values.some((v) => termsMatch(v, p.city))
        ? r(c, "met", `עיר המגורים שלך (${p.city}) מתאימה`)
        : r(c, "unmet", `המלגה מיועדת לתושבי ${list(c.values)}`);
    }
    case "periphery": {
      if (!p.residesInPeriphery) return missing("מגורים בפריפריה");
      return p.residesInPeriphery === "yes"
        ? r(c, "met", "ציינת שאת/ה מתגורר/ת בפריפריה (יש לוודא לפי הגדרת המלגה)")
        : r(c, "unmet", "המלגה מיועדת לתושבי פריפריה");
    }
    case "citizenship": {
      if (!p.citizenship) return missing("אזרחות");
      return c.values.some((v) => termsMatch(v, p.citizenship) || (/ישראל|israel/i.test(v) && /ישראל|israel/i.test(p.citizenship)))
        ? r(c, "met", "האזרחות שלך מתאימה")
        : r(c, "unmet", `נדרשת אזרחות: ${list(c.values)}`);
    }
    case "min_age":
    case "max_age": {
      const age = ageFrom(p.dateOfBirth, now);
      if (age === null) return missing("תאריך לידה");
      const ok = c.kind === "min_age" ? age >= c.value : age <= c.value;
      return ok ? r(c, "met", `הגיל שלך (${age}) מתאים`) : r(c, "unmet", `הגיל שלך (${age}) אינו בטווח (${label})`);
    }
    case "financial_need": {
      if (!p.socioeconomicStatus) return missing("מצב כלכלי");
      if (p.socioeconomicStatus === "low") return r(c, "met", "ציינת מצב כלכלי קשה — יידרשו מסמכים להוכחה");
      if (p.socioeconomicStatus === "medium") return r(c, "verify", "מצב כלכלי בינוני — הזכאות תלויה בקריטריונים המדויקים של המלגה");
      return r(c, "unmet", "המלגה מבוססת על צורך כלכלי, ובפרופיל צוין מצב כלכלי טוב");
    }
    case "max_income_per_capita": {
      const inc = parseFloat(p.monthlyHouseholdIncome ?? "");
      const size = parseFloat(p.householdSize ?? "");
      if (isNaN(inc) || !size) return missing("הכנסה חודשית ומספר נפשות במשק הבית");
      const perCapita = Math.round(inc / size);
      return perCapita <= c.value
        ? r(c, "met", `ההכנסה לנפש שלך (${formatMoney(perCapita)}) עומדת בתקרה`)
        : r(c, "unmet", `ההכנסה לנפש שלך (${formatMoney(perCapita)}) גבוהה מהתקרה (${formatMoney(c.value)})`);
    }
    case "first_generation": {
      if (!p.firstGeneration) return missing("דור ראשון להשכלה גבוהה");
      return p.firstGeneration === "yes" ? r(c, "met", "את/ה דור ראשון להשכלה גבוהה") : r(c, "unmet", "המלגה מיועדת לדור ראשון להשכלה גבוהה");
    }
    case "population": {
      const groups = (p.populationGroups ?? "").split(",").filter(Boolean) as PopulationGroup[];
      if (!p.populationGroups) return r(c, "unknown", `${label} — לא צוינה בפרופיל השתייכות לאוכלוסיות ייעודיות`);
      return c.values.some((v) => groups.includes(v))
        ? r(c, "met", "את/ה משתייך/ת לאוכלוסייה שהמלגה מיועדת לה")
        : r(c, "unmet", `המלגה מיועדת ל: ${list(c.values.map((v) => POPULATION_GROUPS[v]))}`);
    }
    case "text": {
      if (/לא\s+חולצו\s+אוטומטית/.test(c.text)) return r(c, "verify", `לא ניתן לבדוק אוטומטית: ${c.text}`);
      const v = textConditionVerdict(c.text, p);
      if (v === true) return r(c, "met", `לפי הפרופיל שלך את/ה עומד/ת בתנאי: ${c.text}`);
      if (v === false) return r(c, "unmet", `לפי הפרופיל שלך התנאי לא מתקיים: ${c.text}`);
      return r(c, "verify", `לא ניתן לבדוק אוטומטית: ${c.text}`);
    }
  }
}

/**
 * Score 0–100. Met = full weight, unknown = 40%, verify = 50%, unmet = 0.
 * Any unmet *required* criterion caps the score at 20. Optional criteria weigh half.
 */
export function evaluateEligibility(criteria: Criterion[], profile: Profile, now = new Date()): EligibilityResult {
  if (!criteria.length) {
    return {
      score: 50,
      results: [],
      hasBlockingUnmet: false,
      summaryHe: "לא פורסמו תנאי זכאות מובנים למלגה זו — נדרש אימות מול המקור.",
    };
  }
  const results = criteria.map((c) => evaluateCriterion(c, profile, now));
  let total = 0;
  let got = 0;
  let blocking = false;
  for (const res of results) {
    const w = res.criterion.required === false ? 0.5 : 1;
    total += w;
    if (res.outcome === "met") got += w;
    else if (res.outcome === "verify") got += w * 0.5;
    else if (res.outcome === "unknown") got += w * 0.4;
    else if (res.outcome === "unmet" && res.criterion.required !== false) blocking = true;
  }
  let score = Math.round((got / total) * 100);
  if (blocking) score = Math.min(score, 20);
  const met = results.filter((x) => x.outcome === "met").length;
  const unmet = results.filter((x) => x.outcome === "unmet").length;
  const open = results.length - met - unmet;
  const summaryHe = blocking
    ? `נראה שאינך עומד/ת בתנאי חובה (${unmet} תנאים לא מתקיימים).`
    : open
      ? `עומד/ת ב־${met} מתוך ${results.length} תנאים; ${open} תנאים דורשים השלמת מידע או אימות.`
      : `עומד/ת בכל ${results.length} התנאים שניתן לבדוק. אין בכך הבטחה לקבלת המלגה.`;
  return { score, results, hasBlockingUnmet: blocking, summaryHe };
}

export const CRITERION_LABEL = CRITERION_KIND;

/**
 * Priority (higher = act first): eligibility, amount, deadline urgency, ease of application,
 * and volunteering (no-volunteering ranks higher unless the user said they're willing to volunteer).
 */
export function priorityScore(input: {
  eligibility: number;
  amount: number | null;
  deadline: string | null;
  difficulty: string;
  volunteerCategory: string;
  userWillingToVolunteer?: boolean;
}): number {
  const elig = input.eligibility; // 0..100
  const amount = Math.min(1, (input.amount ?? 0) / 20000) * 100;
  const days = daysUntil(input.deadline);
  let deadline = 30;
  if (days !== null) {
    if (days < 0) return 0; // expired
    deadline = days <= 7 ? 100 : days <= 30 ? 75 : days <= 90 ? 50 : 25;
  }
  const ease = input.difficulty === "easy" ? 100 : input.difficulty === "medium" ? 60 : 25;
  const vol = input.volunteerCategory === "none" ? 100 : input.volunteerCategory === "required" ? (input.userWillingToVolunteer ? 70 : 30) : 50;
  return Math.round(elig * 0.45 + amount * 0.2 + deadline * 0.15 + ease * 0.1 + vol * 0.1);
}
