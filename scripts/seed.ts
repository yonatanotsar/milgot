// Seeds sample scholarships (clearly marked as samples — they are NOT real scholarships) and default discovery sources.
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, closeDb } from "../src/lib/db";
import { discoverySources, scholarships, type NewScholarship } from "../src/lib/db/schema";
import { classifyVolunteering } from "../src/lib/scholarships/classify";
import { env } from "../src/lib/env";

function inDays(n: number) {
  const d = new Date(Date.now() + n * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const demo = (slug: string) => `${env.appUrl}/demo-forms/${slug}`;

type Sample = Omit<NewScholarship, "volunteerCategory" | "classificationReason" | "volunteerHours" | "volunteerType"> & { expect: string };

const SAMPLES: Sample[] = [
  {
    expect: "none",
    name: "מלגת הצטיינות אקדמית (דוגמה)",
    organization: "קרן לדוגמה למצוינות",
    description:
      "מלגה לדוגמה לסטודנטים מצטיינים לתואר ראשון בעלי ממוצע 85 ומעלה. המלגה ניתנת על בסיס הישגים אקדמיים בלבד, ללא חובת התנדבות. יש לצרף גיליון ציונים ואישור לימודים ולענות על שאלה פתוחה.",
    sourceUrl: demo("sample-excellence"),
    applicationUrl: demo("sample-excellence"),
    amountMax: 10000,
    deadline: inDays(20),
    status: "open",
    recurrence: "שנתית",
    criteria: [
      { kind: "min_gpa", value: 85, required: true },
      { kind: "degree", values: ["bachelor"], required: true },
      { kind: "citizenship", values: ["ישראלית"], required: true },
    ],
    requiredDocuments: ["transcript", "student_confirmation"],
    formFields: [{ key: "essay_1", labelHe: "ספר/י על עצמך ועל מטרותיך האקדמיות", type: "essay", required: true, question: "ספר/י על עצמך ועל מטרותיך האקדמיות", maxWords: 300 }],
    difficulty: "easy",
    successText: "הבקשה התקבלה",
  },
  {
    expect: "required",
    name: "מלגת מעורבות חברתית בקהילה (דוגמה)",
    organization: "עמותה לדוגמה לקידום קהילתי",
    description:
      "מלגה לדוגמה המותנית ב-120 שעות התנדבות במהלך שנת הלימודים בחונכות של תלמידי בית ספר. ניתן לבצע חלק מהפעילות מרחוק, בהיקף גמיש. המלגה מיועדת לסטודנטים במצב כלכלי המצדיק סיוע.",
    sourceUrl: demo("sample-community"),
    applicationUrl: demo("sample-community"),
    amountMax: 8000,
    deadline: inDays(45),
    status: "open",
    volunteerDuration: "שנת לימודים אחת",
    volunteerLocation: "בתי ספר באזור המגורים",
    criteria: [{ kind: "financial_need", required: true }],
    requiredDocuments: ["student_confirmation", "income_documents"],
    formFields: [{ key: "essay_1", labelHe: "מדוע בחרת להתנדב בקהילה?", type: "essay", required: true, question: "מדוע בחרת להתנדב בקהילה?" }],
    difficulty: "medium",
    successText: "הבקשה התקבלה",
  },
  {
    expect: "none",
    name: "מלגה לחיילים משוחררים מערך הלחימה (דוגמה)",
    organization: "קרן לדוגמה לחיילים משוחררים",
    description: "מלגה לדוגמה ללוחמים ולוחמות שהשתחררו בשלוש השנים האחרונות. אין חובת התנדבות. יש לצרף תעודת שחרור.",
    sourceUrl: demo("sample-excellence") + "?v=soldiers",
    applicationUrl: null,
    amountMax: 6000,
    deadline: inDays(5),
    status: "open",
    criteria: [
      { kind: "military_service", values: ["combat"], required: true },
      { kind: "discharged_within_years", value: 3, required: true },
    ],
    requiredDocuments: ["military_confirmation", "student_confirmation"],
    formFields: [],
    difficulty: "easy",
  },
  {
    expect: "needs_verification",
    name: "מלגה לסטודנטים מהפריפריה (דוגמה)",
    organization: "רשות מקומית לדוגמה",
    description: "מלגה לדוגמה לסטודנטים המתגוררים בפריפריה. פרטים נוספים יפורסמו באתר הרשות.",
    sourceUrl: demo("sample-captcha"),
    applicationUrl: demo("sample-captcha"),
    amountMax: 5000,
    deadline: inDays(60),
    status: "open",
    criteria: [
      { kind: "periphery", required: true },
      { kind: "text", text: "תושב/ת הרשות לפחות שנתיים", required: true },
    ],
    requiredDocuments: ["id_card", "student_confirmation"],
    formFields: [],
    difficulty: "medium",
  },
  {
    expect: "none",
    name: "מלגת STEM בינלאומית (דוגמה)",
    nameOriginal: "Sample Global STEM Scholarship (Example)",
    originalLanguage: "en",
    organization: "Example Foundation",
    description:
      "מלגה לדוגמה (פורסמה במקור באנגלית) לסטודנטים להנדסה ולמדעי המחשב. אין חובת התנדבות. הסכום נקוב בדולרים. ההגשה מחייבת התחברות לחשבון באתר הקרן.",
    descriptionOriginal:
      "Sample scholarship for engineering and computer science students. No volunteering is required. The award is paid in US dollars. Applying requires signing in to the foundation's portal.",
    sourceUrl: demo("sample-login"),
    applicationUrl: demo("sample-login"),
    amountMax: 2000,
    currency: "USD",
    deadline: inDays(35),
    status: "open",
    criteria: [{ kind: "field_of_study", values: ["engineering", "computer science"], required: true }],
    requiredDocuments: ["transcript", "cv", "recommendation_letter"],
    formFields: [{ key: "essay_1", labelHe: "תאר/י פרויקט טכנולוגי שעבדת עליו", labelOriginal: "Describe a technical project you worked on", type: "essay", required: true, question: "תאר/י פרויקט טכנולוגי שעבדת עליו" }],
    fieldsOfStudy: ["engineering", "computer science"],
    difficulty: "hard",
  },
  {
    expect: "required",
    name: "מלגת סיוע כלכלי (דוגמה)",
    organization: "קרן לדוגמה לסיוע לסטודנטים",
    description: "מלגה לדוגמה לסטודנטים עם הכנסה לנפש של עד 3,500 ₪. המלגה מותנית ב-60 שעות התנדבות בארגון חברתי לבחירת הסטודנט.",
    sourceUrl: demo("sample-community") + "?v=need",
    applicationUrl: null,
    amountMax: 7000,
    deadline: inDays(30),
    status: "open",
    criteria: [{ kind: "max_income_per_capita", value: 3500, required: true }],
    requiredDocuments: ["income_documents", "bank_confirmation", "id_card"],
    formFields: [],
    difficulty: "medium",
  },
  {
    expect: "none",
    name: "מלגה לסטודנטים לרפואה (דוגמה)",
    organization: "קרן לדוגמה לרפואה",
    description: "מלגה לדוגמה לסטודנטים לרפואה. ללא חובת התנדבות. ההרשמה הסתיימה.",
    sourceUrl: demo("sample-excellence") + "?v=medicine",
    applicationUrl: null,
    amountMax: 12000,
    deadline: inDays(-10),
    status: "closed",
    criteria: [{ kind: "field_of_study", values: ["רפואה"], required: true }],
    requiredDocuments: ["transcript"],
    formFields: [],
    difficulty: "medium",
  },
];

const SOURCES = [
  { kind: "search", name: "מלגות לסטודנטים (כללי)", query: "מלגות לסטודנטים בישראל הרשמה פתוחה", language: "he" },
  { kind: "search", name: "מלגות ללא התנדבות", query: "מלגות לסטודנטים ללא חובת התנדבות", language: "he" },
  { kind: "search", name: "מלגות לחיילים משוחררים", query: "מלגות לחיילים משוחררים ולוחמים", language: "he" },
  { kind: "search", name: "מלגות הצטיינות במוסדות אקדמיים", query: "מלגות הצטיינות דיקנאט הסטודנטים", language: "he" },
  { kind: "search", name: "מלגות לפי מצב סוציו-אקונומי", query: "מלגות סיוע כלכלי לסטודנטים", language: "he" },
  { kind: "search", name: "מלגות לסטודנטים בישראל (חיפוש באנגלית)", query: "scholarships for students in Israel open applications", language: "en" },
];

/** Public pages that list scholarships, checked by hand: reachable, allowed by robots.txt, server-rendered, with links to individual scholarships.
 *  Added to existing installations too (by URL). `query` on a page source = only follow links whose address contains it. */
const PAGE_SOURCES = [
  { kind: "page", name: "Grantly — מאגר מלגות לסטודנטים", url: "https://grantly.co.il/scholarships", query: "/scholarship/", language: "he" },
  { kind: "page", name: "Grantly — מלגות בלי התנדבות", url: "https://grantly.co.il/milgot/bli-hitnadvut", query: "/scholarship/", volunteerHint: "none", language: "he" },
  { kind: "page", name: "מכללת לוינסקי-וינגייט — מלגות חיצוניות", url: "https://www.l-w.ac.il/dekanat/external-scholarships/", language: "he" },
  { kind: "page", name: "המכללה האקדמית אשקלון — מלגות חיצוניות", url: "https://www.aac.ac.il/dean/%D7%93%D7%99%D7%A7%D7%90%D7%9F-%D7%94%D7%A1%D7%98%D7%95%D7%93%D7%A0%D7%98%D7%99%D7%9D/%D7%9E%D7%9C%D7%92%D7%95%D7%AA/%D7%9E%D7%9C%D7%92%D7%95%D7%AA-%D7%97%D7%99%D7%A6%D7%95%D7%A0%D7%99%D7%95%D7%AA/", language: "he" },
];

async function main() {
  let created = 0;
  // --sources-only: production setup without the sample scholarships.
  const samples = process.argv.includes("--sources-only") ? [] : SAMPLES;
  for (const s of samples) {
    const { expect, ...rec } = s;
    const vol = classifyVolunteering(rec.description ?? "");
    if (vol.category !== expect) throw new Error(`סיווג לא צפוי עבור ${rec.name}: ${vol.category}`);
    const exists = await db.query.scholarships.findFirst({ where: eq(scholarships.sourceUrl, rec.sourceUrl) });
    if (exists) continue;
    await db.insert(scholarships).values({
      ...rec,
      volunteerCategory: vol.category,
      volunteerHours: vol.hours,
      volunteerType: vol.type,
      volunteerFlexible: vol.flexible,
      volunteerRemote: vol.remote,
      classificationReason: vol.reasonHe,
      isSample: true,
      verified: false,
      sourceConfirmed: false,
      automationSupport: rec.applicationUrl ? "unknown" : "manual",
      automationNote: rec.applicationUrl ? null : "למלגת הדוגמה הזו אין טופס מקוון — הגשה ידנית מודרכת.",
    });
    created++;
  }
  const existingSources = await db.select().from(discoverySources);
  let srcCreated = 0;
  if (!existingSources.length) {
    for (const s of SOURCES) {
      await db.insert(discoverySources).values(s);
      srcCreated++;
    }
  }
  const knownUrls = new Set(existingSources.map((s) => s.url));
  for (const s of PAGE_SOURCES) {
    if (knownUrls.has(s.url)) continue;
    await db.insert(discoverySources).values(s);
    srcCreated++;
  }
  console.log(`✔ נוספו ${created} מלגות דוגמה ו-${srcCreated} מקורות סריקה`);
  await closeDb();
}

main().catch((e) => {
  console.error("✘ שגיאה בזריעת הנתונים:", e);
  process.exit(1);
});
