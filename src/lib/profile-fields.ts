// Definition of every profile field. "sensitive" fields are encrypted at rest and redacted before any AI call.
import { DEGREES, POPULATION_GROUPS, SERVICE_TYPES, YES_NO } from "./i18n/he";
import { FIELDS_OF_STUDY, INSTITUTIONS } from "./i18n/academic";

export type ProfileFieldType = "text" | "textarea" | "email" | "tel" | "date" | "number" | "select" | "multiselect";

export interface ProfileFieldDef {
  key: string;
  label: string;
  section: SectionKey;
  type: ProfileFieldType;
  sensitive?: boolean;
  options?: Record<string, string>;
  help?: string;
  /** Counts toward the "profile completeness" indicator. */
  core?: boolean;
  /** Suggestions shown while typing (free text is still allowed). */
  suggestions?: string[];
  placeholder?: string;
}

export type SectionKey = "personal" | "academic" | "service" | "socio" | "conditions" | "background" | "bank";

export const SECTIONS: Record<SectionKey, string> = {
  personal: "פרטים אישיים",
  academic: "לימודים",
  service: "שירות צבאי / לאומי",
  socio: "רקע סוציו־אקונומי ומשפחתי",
  conditions: "שאלון תנאים נפוצים במלגות",
  background: "התנדבות, הישגים ומטרות",
  bank: "פרטי חשבון בנק (לקבלת המלגה)",
};

export const PROFILE_FIELDS: ProfileFieldDef[] = [
  // Personal
  { key: "fullName", label: "שם מלא", section: "personal", type: "text", core: true },
  { key: "fullNameEnglish", label: "שם מלא באנגלית (כפי שמופיע בדרכון)", section: "personal", type: "text", help: "נדרש לטפסים באנגלית בלבד" },
  { key: "idNumber", label: "מספר תעודת זהות", section: "personal", type: "text", sensitive: true, core: true },
  { key: "dateOfBirth", label: "תאריך לידה", section: "personal", type: "date", sensitive: true, core: true },
  { key: "gender", label: "מגדר", section: "personal", type: "select", options: { female: "אישה", male: "גבר", other: "אחר / מעדיף/ה לא לציין" }, help: "משמש רק למלגות ייעודיות" },
  { key: "email", label: "דואר אלקטרוני", section: "personal", type: "email", core: true },
  { key: "phone", label: "טלפון נייד", section: "personal", type: "tel", sensitive: true, core: true },
  { key: "address", label: "כתובת מגורים (רחוב ומספר)", section: "personal", type: "text", sensitive: true },
  { key: "city", label: "עיר / יישוב מגורים", section: "personal", type: "text", core: true },
  { key: "country", label: "ארץ מגורים", section: "personal", type: "text" },
  { key: "citizenship", label: "אזרחות", section: "personal", type: "text", core: true },
  { key: "residesInPeriphery", label: "מתגורר/ת בפריפריה (לפי הגדרת המוסד / המדינה)", section: "personal", type: "select", options: YES_NO },
  // Academic
  { key: "institution", label: "מוסד לימודים", section: "academic", type: "text", core: true, suggestions: INSTITUTIONS, help: "התחילו להקליד ובחרו מהרשימה. אם המוסד לא מופיע, כתבו את שמו המלא." },
  { key: "degree", label: "סוג תואר", section: "academic", type: "select", options: DEGREES, core: true },
  { key: "fieldOfStudy", label: "תחום / חוג לימודים", section: "academic", type: "text", core: true, suggestions: FIELDS_OF_STUDY, help: "בחרו מהרשימה או כתבו את שם החוג. בתואר דו-חוגי כתבו את שני החוגים, למשל: כלכלה ומדעי המדינה." },
  { key: "academicYear", label: "שנת לימודים (1, 2, 3...)", section: "academic", type: "number", core: true },
  { key: "gpa", label: "ממוצע ציונים אקדמי (0–100)", section: "academic", type: "number", help: "בשנה א' לפני שיש ציונים — השאירו ריק. המערכת לא תפסול מלגות בגלל זה, ותסמן אותן לבדיקה." },
  { key: "bagrutAverage", label: "ממוצע בגרות", section: "academic", type: "number", help: "מלגות רבות לשנה א' מתחשבות בבגרות" },
  { key: "psychometricScore", label: "ציון פסיכומטרי (200–800)", section: "academic", type: "number" },
  { key: "studentIdNumber", label: "מספר סטודנט", section: "academic", type: "text" },
  { key: "firstGeneration", label: "דור ראשון להשכלה גבוהה במשפחה", section: "academic", type: "select", options: YES_NO },
  // Service
  { key: "serviceType", label: "סוג שירות", section: "service", type: "select", options: SERVICE_TYPES, core: true },
  { key: "serviceDetails", label: "פרטי השירות (יחידה, תפקיד, משך)", section: "service", type: "textarea" },
  { key: "dischargeDate", label: "תאריך שחרור", section: "service", type: "date" },
  { key: "militaryUnit", label: "יחידה צבאית (למשל: אגוז, גולני, 8200)", section: "service", type: "text" },
  { key: "reserveDaysLastYear", label: "ימי מילואים בשנה האחרונה", section: "service", type: "number" },
  // Socio-economic
  { key: "familyStatus", label: "מצב משפחתי", section: "socio", type: "select", options: { single: "רווק/ה", married: "נשוי/אה", divorced: "גרוש/ה", widowed: "אלמן/ה" } },
  { key: "children", label: "מספר ילדים", section: "socio", type: "number" },
  { key: "householdSize", label: "מספר נפשות במשק הבית", section: "socio", type: "number", sensitive: true },
  { key: "monthlyHouseholdIncome", label: "הכנסה חודשית ברוטו של משק הבית (₪)", section: "socio", type: "number", sensitive: true },
  { key: "socioeconomicStatus", label: "מצב כלכלי (הערכה עצמית)", section: "socio", type: "select", options: { low: "קשה", medium: "בינוני", high: "טוב" }, sensitive: true },
  { key: "financialBackground", label: "רקע כלכלי ומשפחתי (חופשי)", section: "socio", type: "textarea", sensitive: true, help: "מידע זה ישמש לכתיבת טיוטות בלבד ולא יישלח ללא אישורך" },
  { key: "populationGroups", label: "השתייכות לאוכלוסיות ייעודיות", section: "socio", type: "multiselect", options: POPULATION_GROUPS },
  { key: "employmentStatus", label: "מצב תעסוקתי", section: "socio", type: "select", options: { not_working: "לא עובד/ת", part_time: "משרה חלקית", full_time: "משרה מלאה", self_employed: "עצמאי/ת" } },
  { key: "monthlyWorkHours", label: "שעות עבודה בחודש", section: "socio", type: "number" },
  // Common conditions. Answering "לא" lets the app rule out scholarships by itself instead of asking each time.
  // Origin, health and bereavement answers are sensitive: encrypted and never sent to AI services.
  { key: "ethiopianOrigin", label: "אני או אחד מהוריי נולדנו באתיופיה", section: "conditions", type: "select", options: YES_NO, sensitive: true, help: "התשובות כאן משמשות רק לבדיקת תנאי זכאות. ענו בכנות: המערכת תשתמש בהן בשמך." },
  { key: "harediBackground", label: "התחנכתי במערכת החינוך החרדית", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "minorityCommunity", label: "אני בן/בת החברה הערבית, הדרוזית, הבדואית או הצ'רקסית", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "newImmigrant", label: "אני עולה חדש/ה", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "loneSoldier", label: "שירתתי כחייל/ת בודד/ה", section: "conditions", type: "select", options: YES_NO },
  { key: "activeReservist", label: "אני משרת/ת מילואים פעיל/ה", section: "conditions", type: "select", options: YES_NO },
  { key: "disability", label: "אני מוכר/ת כאדם עם מוגבלות או לקות", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "idfDisabled", label: "אני נכה צה\"ל או נפגע/ת פעולות איבה", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "bereavedFamily", label: "אני בן/בת משפחה שכולה (צה\"ל או פעולות איבה)", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "singleParent", label: "אני הורה יחיד/ה", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "october7Affected", label: "נפגעתי ישירות מאירועי 7 באוקטובר (תושב/ת עוטף, שורד/ת, משפחת חטופים)", section: "conditions", type: "select", options: YES_NO, sensitive: true },
  { key: "competitiveAthlete", label: "אני ספורטאי/ת פעיל/ה בענף תחרותי", section: "conditions", type: "select", options: YES_NO },
  { key: "livesInRegionalCouncil", label: "אני גר/ה ביישוב של מועצה אזורית", section: "conditions", type: "select", options: YES_NO },
  { key: "regionalCouncil", label: "שם המועצה האזורית", section: "conditions", type: "text" },
  // Background
  { key: "volunteerExperience", label: "ניסיון בהתנדבות", section: "background", type: "textarea" },
  { key: "communityInvolvement", label: "מעורבות קהילתית", section: "background", type: "textarea" },
  { key: "achievements", label: "הישגים מיוחדים", section: "background", type: "textarea" },
  { key: "goals", label: "מטרות אקדמיות ומקצועיות", section: "background", type: "textarea", core: true },
  { key: "volunteerPreference", label: "נכונות להתנדב במסגרת מלגה", section: "background", type: "select", options: { yes: "כן", no: "לא", depends: "תלוי בהיקף" } },
  { key: "maxVolunteerHours", label: "מקסימום שעות התנדבות בשנה שאני מוכן/ה להשקיע", section: "background", type: "number" },
  // Bank
  { key: "bankName", label: "שם הבנק", section: "bank", type: "text", sensitive: true },
  { key: "bankBranch", label: "מספר סניף", section: "bank", type: "text", sensitive: true },
  { key: "bankAccount", label: "מספר חשבון", section: "bank", type: "text", sensitive: true },
];

export const FIELD_BY_KEY = Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, f])) as Record<string, ProfileFieldDef>;

export const SENSITIVE_KEYS = new Set(PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => f.key));

export function profileFieldLabel(key: string): string {
  return FIELD_BY_KEY[key]?.label ?? key;
}

/** Human-readable value (translates select options). */
export function displayProfileValue(key: string, value: string | undefined): string {
  if (!value) return "";
  const def = FIELD_BY_KEY[key];
  if (def?.type === "multiselect" && def.options) {
    return value
      .split(",")
      .filter(Boolean)
      .map((v) => def.options![v] ?? v)
      .join(", ");
  }
  if (def?.options) return def.options[value] ?? value;
  return value;
}
