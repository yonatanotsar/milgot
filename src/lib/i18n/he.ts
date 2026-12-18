// All user-facing Hebrew labels for internal enum values.
import type {
  ApplicationStatus,
  AutomationSupport,
  DegreeLevel,
  Difficulty,
  DocumentStatus,
  NotificationPriority,
  PopulationGroup,
  ScholarshipStatus,
  ServiceType,
  VolunteerCategory,
} from "../types";

export const APPLICATION_STATUS: Record<ApplicationStatus, string> = {
  discovered: "התגלתה",
  eligibility_confirmed: "הזכאות אושרה",
  missing_info: "חסר מידע",
  ready_for_review: "מוכנה לבדיקה",
  awaiting_approval: "ממתינה לאישורי",
  submitted: "הוגשה",
  under_review: "בבדיקה",
  accepted: "התקבלה",
  rejected: "נדחתה",
  expired: "פג תוקף",
  withdrawn: "לא רלוונטית",
};

export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  "discovered",
  "eligibility_confirmed",
  "missing_info",
  "ready_for_review",
  "awaiting_approval",
  "submitted",
  "under_review",
  "accepted",
  "rejected",
  "expired",
  "withdrawn",
];

export const VOLUNTEER_CATEGORY: Record<VolunteerCategory, string> = {
  none: "ללא התנדבות",
  required: "עם התנדבות",
  needs_verification: "דורש אימות",
};

export const SCHOLARSHIP_STATUS: Record<ScholarshipStatus, string> = {
  open: "פתוחה להגשה",
  upcoming: "תיפתח בקרוב",
  closed: "סגורה",
  unknown: "סטטוס לא ידוע",
};

export const DIFFICULTY: Record<Difficulty, string> = { easy: "קלה", medium: "בינונית", hard: "מורכבת" };

export const AUTOMATION: Record<AutomationSupport, string> = {
  auto: "תומכת במילוי והגשה אוטומטיים",
  manual: "הגשה ידנית מודרכת",
  unknown: "טרם נבדק",
};

export const PRIORITY: Record<NotificationPriority, string> = { critical: "קריטי", important: "חשוב", normal: "רגיל" };

export const DOCUMENT_STATUS: Record<DocumentStatus, string> = {
  uploaded: "הועלה – ממתין לאימות",
  verified: "אומת",
  rejected: "נדחה",
};

export const DOCUMENT_TYPES: Record<string, string> = {
  id_card: "תעודת זהות (כולל ספח)",
  student_confirmation: "אישור לימודים",
  transcript: "גיליון ציונים",
  bagrut_certificate: "תעודת בגרות",
  psychometric_score: "אישור ציון פסיכומטרי",
  bank_confirmation: "אישור ניהול חשבון בנק",
  military_confirmation: "אישור שירות צבאי / לאומי (תעודת שחרור)",
  income_documents: "מסמכי הכנסה (תלושים / שומה)",
  recommendation_letter: "מכתב המלצה",
  tuition_invoice: "דרישת תשלום שכר לימוד",
  cv: "קורות חיים",
  certificate: "תעודה / אישור אחר",
  motivation_letter: "מכתב מוטיבציה",
  other: "מסמך אחר",
};

export const SERVICE_TYPES: Record<ServiceType, string> = {
  combat: "שירות קרבי",
  combat_support: "תומך לחימה",
  regular: "שירות צבאי סדיר",
  national_service: "שירות לאומי / אזרחי",
  reserve: "משרת/ת מילואים פעיל/ה",
  exempt: "פטור משירות",
  not_yet: "טרם התגייס/ה",
};

export const DEGREES: Record<DegreeLevel, string> = {
  pre_academic: "מכינה קדם־אקדמית",
  practical_engineer: "הנדסאות / טכנאות",
  bachelor: "תואר ראשון",
  master: "תואר שני",
  phd: "דוקטורט",
};

export const POPULATION_GROUPS: Record<PopulationGroup, string> = {
  new_immigrant: "עולה חדש/ה",
  lone_soldier: "חייל/ת בודד/ה",
  ethiopian_origin: "יוצאי אתיופיה",
  arab: "החברה הערבית",
  druze: "העדה הדרוזית",
  bedouin: "החברה הבדואית",
  haredi: "החברה החרדית",
  single_parent: "הורה יחיד/ה",
  disability: "סטודנט/ית עם מוגבלות",
  youth_at_risk_graduate: "בוגר/ת מסגרות לנוער בסיכון",
  foster_care_graduate: "בוגר/ת פנימייה / אומנה",
};

export const CRITERION_KIND: Record<string, string> = {
  field_of_study: "תחום לימודים",
  institution: "מוסד לימודים",
  degree: "סוג תואר",
  academic_year: "שנת לימודים",
  min_gpa: "ממוצע ציונים מינימלי",
  military_service: "שירות צבאי / לאומי",
  discharged_within_years: "שחרור משירות",
  residence_city: "מקום מגורים",
  periphery: "מגורים בפריפריה",
  citizenship: "אזרחות",
  min_age: "גיל מינימלי",
  max_age: "גיל מקסימלי",
  financial_need: "מצב כלכלי",
  max_income_per_capita: "הכנסה לנפש",
  first_generation: "דור ראשון להשכלה גבוהה",
  population: "אוכלוסייה ייעודית",
  text: "דרישה נוספת",
};

export const ACTOR: Record<string, string> = { system: "המערכת", user: "אני", ai: "עוזר AI" };

export const YES_NO: Record<string, string> = { yes: "כן", no: "לא" };
