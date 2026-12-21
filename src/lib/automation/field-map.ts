// Maps form-field labels (Hebrew or English) to profile keys / document types.
import { normalizeTerm } from "../scholarships/synonyms";

const PROFILE_PATTERNS: [RegExp, string][] = [
  [/(שם\s*פרטי|first\s*name|given\s*name)/i, "firstName"],
  [/((?<!ו)שם\s*(ה)?משפחה|last\s*name|surname|family\s*name)/i, "lastName"],
  [/(שם\s*מלא|full\s*name|^name$|^שם$|^שם\s*(ה)?(מגיש|מועמד)\S*$|שם\s*ושם\s*משפחה)/i, "fullName"],
  [/(ת[.״"]?\s*ז|תעודת\s*זהות|מספר\s*זהות|id\s*(number|no)|national\s*id)/i, "idNumber"],
  [/(תאריך\s*לידה|date\s*of\s*birth|birth\s*date|dob)/i, "dateOfBirth"],
  [/(דוא[״"]?ל|דואר\s*אלקטרוני|אימייל|מייל|e-?mail)/i, "email"],
  [/(טלפון|נייד|phone|mobile)/i, "phone"],
  [/(כתובת|address)/i, "address"],
  [/(עיר|ישוב|יישוב|city|town)/i, "city"],
  [/(אזרחות|citizenship|nationality)/i, "citizenship"],
  [/(מוסד\s*(ה)?לימודים|אוניברסיטה|מכללה|institution|university|college)/i, "institution"],
  [/(חוג|תחום\s*(ה)?לימודים|תוכנית\s*(ה)?לימודים|תכנית\s*(ה)?לימודים|מגמה|field\s*of\s*study|major|faculty)/i, "fieldOfStudy"],
  [/(שנת\s*לימודים|academic\s*year|year\s*of\s*study)/i, "academicYear"],
  [/(סוג\s*(ה)?תואר|degree|שלב\s*(ה)?(נוכחי|לימודים|אקדמי)|study\s*level|academic\s*level)/i, "degree"],
  [/(בגרות|matriculation|bagrut)/i, "bagrutAverage"],
  [/(פסיכומטרי|psychometric)/i, "psychometricScore"],
  [/(ממוצע|gpa|grade\s*average)/i, "gpa"],
  [/(מספר\s*סטודנט|student\s*id)/i, "studentIdNumber"],
  [/(סוג\s*שירות|שירות\s*צבאי|military\s*service|service\s*type)/i, "serviceType"],
  [/(תאריך\s*שחרור|discharge\s*date)/i, "dischargeDate"],
  [/(מצב\s*משפחתי|marital|family\s*status)/i, "familyStatus"],
  [/(נפשות|household\s*size)/i, "householdSize"],
  [/(הכנסה|income)/i, "monthlyHouseholdIncome"],
  [/(בנק|bank\s*name)/i, "bankName"],
  [/(סניף\s*(ה)?בנק|מספר\s*(ה)?סניף|bank\s*branch|branch\s*(number|no|code))/i, "bankBranch"],
  [/(מספר\s*חשבון|account\s*number)/i, "bankAccount"],
];

const DOC_PATTERNS: [RegExp, string][] = [
  [/(בגרות|matriculation|bagrut)/i, "bagrut_certificate"],
  [/(פסיכומטרי|psychometric)/i, "psychometric_score"],
  [/(גיליון\s*ציונים|ציונים|transcript|grades)/i, "transcript"],
  [/(אישור\s*לימודים|student\s*(status|confirmation)|enrollment)/i, "student_confirmation"],
  [/(תעודת\s*זהות|ספח|id\s*(card|copy))/i, "id_card"],
  [/(חשבון\s*בנק|bank)/i, "bank_confirmation"],
  [/(שחרור|שירות|military|discharge)/i, "military_confirmation"],
  [/(הכנסה|תלוש|שומה|income|pay\s*slip)/i, "income_documents"],
  [/(המלצה|recommendation)/i, "recommendation_letter"],
  [/(קורות\s*חיים|cv|resume)/i, "cv"],
  [/(שכר\s*לימוד|tuition)/i, "tuition_invoice"],
];

export function mapLabelToProfileKey(label: string): string | undefined {
  const l = normalizeTerm(label);
  return PROFILE_PATTERNS.find(([re]) => re.test(l))?.[1];
}

export function mapLabelToDocumentType(label: string): string {
  const l = normalizeTerm(label);
  return DOC_PATTERNS.find(([re]) => re.test(l))?.[1] ?? "other";
}
