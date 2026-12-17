// Claude API integration. Every prompt enforces the same rules: no invented facts, Hebrew output,
// and explicit "needs verification" when the source is unclear.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "../env";

let client: Anthropic | null = null;

/** Server-side refusal fallback: if the primary model declines, the API retries on a suitable fallback model. */
const FALLBACK: { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: "default" } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

export function aiAvailable() {
  return env.anthropicConfigured;
}

function getClient() {
  if (!aiAvailable()) throw new AiUnavailableError();
  client ??= new Anthropic();
  return client;
}

export class AiUnavailableError extends Error {
  constructor() {
    super("שירות ה-AI אינו מחובר. אפשר להיעזר בכפתור \"כתיבה בעזרת Claude\" במסגרת המנוי שלך.");
  }
}

export function aiErrorMessage(err: unknown): string {
  if (err instanceof AiUnavailableError) return err.message;
  if (err instanceof Anthropic.AuthenticationError) return "מפתח ה-API של Claude אינו תקין.";
  if (err instanceof Anthropic.RateLimitError) return "חריגה ממכסת הבקשות ל-Claude. נסו שוב בעוד מספר דקות.";
  if (err instanceof Anthropic.APIConnectionError) return "לא ניתן להתחבר לשירות Claude. בדקו את החיבור לרשת.";
  if (err instanceof Anthropic.APIError) return `שגיאה משירות Claude (${err.status}).`;
  return err instanceof Error ? err.message : "שגיאה לא צפויה בשירות ה-AI.";
}

const NO_FABRICATION = `כללים מחייבים:
- אל תמציא/י מידע. השתמש/י אך ורק במידע שמופיע בטקסט המקור או בנתונים שסופקו.
- אם פרט אינו מופיע במקור — השאר/י אותו ריק (null) ואל תנחש/י.
- כתוב/י את כל השדות המיועדים למשתמש בעברית תקנית. שמות רשמיים של מוסדות ומותגים ניתן להשאיר בשפת המקור.`;

// ---------- Scholarship extraction ----------

const CriterionSchema = z.object({
  kind: z.enum([
    "field_of_study",
    "institution",
    "degree",
    "academic_year",
    "min_gpa",
    "military_service",
    "discharged_within_years",
    "residence_city",
    "periphery",
    "citizenship",
    "min_age",
    "max_age",
    "financial_need",
    "max_income_per_capita",
    "first_generation",
    "population",
    "text",
  ]),
  values: z.array(z.string()).describe("ערכים לתנאי (למשל תחומי לימוד, ערים, סוגי שירות: combat/combat_support/regular/national_service/reserve, תארים: bachelor/master/phd/practical_engineer/pre_academic, אוכלוסיות: new_immigrant/lone_soldier/ethiopian_origin/arab/druze/bedouin/haredi/single_parent/disability)"),
  value: z.number().nullable().describe("ערך מספרי לתנאים מספריים (ממוצע, גיל, שנים, הכנסה)"),
  required: z.boolean(),
  labelHe: z.string().describe("תיאור התנאי בעברית"),
});

export const ExtractedScholarshipSchema = z.object({
  nameHe: z.string().describe("שם המלגה בעברית (תרגום אם המקור באנגלית)"),
  nameOriginal: z.string().nullable(),
  organization: z.string(),
  descriptionHe: z.string().describe("תיאור קצר בעברית של המלגה ושל תנאיה"),
  originalLanguage: z.enum(["he", "en", "other"]),
  sourceUrl: z.string(),
  applicationUrl: z.string().nullable(),
  amountMin: z.number().nullable(),
  amountMax: z.number().nullable(),
  currency: z.string().describe("קוד מטבע ISO, למשל ILS או USD"),
  amountText: z.string().nullable(),
  deadline: z.string().nullable().describe("YYYY-MM-DD רק אם מופיע במפורש"),
  opensAt: z.string().nullable(),
  recurrence: z.string().nullable().describe("למשל 'שנתית' אם המקור מציין שהמלגה נפתחת מדי שנה"),
  status: z.enum(["open", "upcoming", "closed", "unknown"]),
  volunteer: z.object({
    category: z.enum(["none", "required", "needs_verification"]),
    evidenceQuote: z.string().nullable().describe("ציטוט מדויק מטקסט המקור שעליו מבוסס הסיווג; null אם אין"),
    hours: z.number().nullable(),
    typeHe: z.string().nullable(),
    durationHe: z.string().nullable(),
    locationHe: z.string().nullable(),
    flexible: z.boolean().nullable(),
    remote: z.boolean().nullable(),
  }),
  criteria: z.array(CriterionSchema),
  requiredDocuments: z
    .array(z.string())
    .describe("סוגי מסמכים מתוך: id_card, student_confirmation, transcript, bagrut_certificate, psychometric_score, bank_confirmation, military_confirmation, income_documents, recommendation_letter, tuition_invoice, cv, certificate, motivation_letter, other"),
  essayQuestions: z.array(z.string()).describe("שאלות פתוחות / חיבורים שנדרשים בבקשה, בעברית"),
  difficulty: z.enum(["easy", "medium", "hard"]),
  fieldsOfStudy: z.array(z.string()),
  institutions: z.array(z.string()),
});

export type ExtractedScholarship = z.infer<typeof ExtractedScholarshipSchema>;

const ExtractionResultSchema = z.object({
  scholarships: z.array(ExtractedScholarshipSchema),
});

export async function extractScholarshipsFromText(sourceUrl: string, text: string): Promise<ExtractedScholarship[]> {
  const c = getClient();
  const res = await c.messages.parse({
    model: env.anthropicModel,
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(ExtractionResultSchema) },
    system: `את/ה מנתח/ת עמודי אינטרנט של מלגות לסטודנטים בישראל ומחלץ/ת מהם נתונים מובנים.
${NO_FABRICATION}
- סווג/י התנדבות: "none" רק אם המקור אומר במפורש שאין חובת התנדבות; "required" אם המקור מציין חובת התנדבות / מעורבות / חונכות / הוראה / שעות פעילות; בכל מקרה אחר "needs_verification".
- לכל סיווג שאינו needs_verification חובה לצרף ציטוט מדויק מהמקור ב-evidenceQuote.
- אם העמוד אינו מתאר מלגות — החזר/י רשימה ריקה.`,
    messages: [
      {
        role: "user",
        content: `כתובת המקור: ${sourceUrl}\n\nטקסט העמוד:\n"""\n${text}\n"""\n\nחלץ/י את כל המלגות המתוארות בעמוד.`,
      },
    ],
  });
  if (res.stop_reason === "refusal") return [];
  return res.parsed_output?.scholarships ?? [];
}

// ---------- Web search discovery ----------

const SearchHitSchema = z.object({
  results: z.array(
    z.object({
      name: z.string(),
      organization: z.string(),
      url: z.string().describe("כתובת עמוד המלגה הרשמי כפי שהופיעה בתוצאות החיפוש"),
      snippetHe: z.string(),
    }),
  ),
});

export type SearchHit = z.infer<typeof SearchHitSchema>["results"][number];

/** Uses Claude's web search tool to find scholarship pages for a query. Only URLs returned by the search tool are kept. */
export async function searchScholarshipsWeb(query: string): Promise<SearchHit[]> {
  const c = getClient();
  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `חפש/י ברשת מלגות לסטודנטים בישראל עבור השאילתה: "${query}".
התמקד/י בעמודים רשמיים (מוסדות אקדמיים, gov.il, קרנות, עמותות, רשויות מקומיות).
בסיום, החזר/י JSON בלבד (ללא טקסט נוסף) במבנה:
{"results":[{"name":"...","organization":"...","url":"...","snippetHe":"..."}]}
כלול/י רק מלגות שמצאת בפועל בתוצאות החיפוש, עם הכתובת המדויקת שהופיעה בתוצאות. אל תמציא/י מלגות או כתובות.`,
    },
  ];
  const seenUrls = new Set<string>();
  let finalText = "";
  for (let i = 0; i < 4; i++) {
    const res = await c.messages.create({
      model: env.anthropicModel,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 6, user_location: { type: "approximate", country: "IL" } }],
      messages,
    });
    for (const block of res.content) {
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result") seenUrls.add(r.url);
      }
      if (block.type === "text") finalText += block.text;
    }
    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      finalText = "";
      continue;
    }
    break;
  }
  const json = finalText.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return [];
  const parsed = SearchHitSchema.safeParse(JSON.parse(json));
  if (!parsed.success) return [];
  // Anti-fabrication: keep only URLs that the search tool actually returned.
  return parsed.data.results.filter((r) => seenUrls.has(r.url) || [...seenUrls].some((u) => sameUrl(u, r.url)));
}

function sameUrl(a: string, b: string) {
  const n = (u: string) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "").toLowerCase();
  return n(a) === n(b);
}

// ---------- Drafting ----------

export async function draftEssay(input: {
  question: string;
  maxWords?: number;
  scholarshipName: string;
  scholarshipDescription: string;
  profile: Record<string, string>;
}): Promise<string> {
  const c = getClient();
  const stream = c.beta.messages.stream({
    ...FALLBACK,
    model: env.anthropicModel,
    max_tokens: 8000,
    output_config: { effort: "medium" },
    system: `את/ה עוזר/ת לסטודנט/ית בישראל לנסח תשובות לבקשות מלגה.
${NO_FABRICATION}
- כתוב/י בגוף ראשון, בעברית, בטון אישי וכן.
- השתמש/י רק בעובדות מהפרופיל שסופק. אם חסר מידע הדרוש לתשובה טובה, כתוב/י במקום המתאים [להשלמה: תיאור המידע החסר] ואל תמציא/י.
- אל תכלול/י מספרי זהות, טלפון או פרטי בנק.
- החזר/י את טקסט התשובה בלבד.`,
    messages: [
      {
        role: "user",
        content: `מלגה: ${input.scholarshipName}\nתיאור המלגה: ${input.scholarshipDescription}\n\nהשאלה: ${input.question}${
          input.maxWords ? `\nאורך מרבי: ${input.maxWords} מילים` : ""
        }\n\nנתוני הפרופיל המאומתים שלי (JSON):\n${JSON.stringify(input.profile, null, 2)}`,
      },
    ],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Claude סירב לנסח טיוטה זו. ניתן לכתוב את התשובה ידנית.");
  return msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

export async function translateToHebrew(text: string): Promise<string> {
  const c = getClient();
  const res = await c.messages.create({
    model: env.anthropicModel,
    max_tokens: 16000,
    output_config: { effort: "low" },
    system: "תרגם/י את הטקסט לעברית תקנית וברורה. שמור/י על שמות רשמיים של מוסדות. אל תוסיף/י ואל תשמיט/י מידע. החזר/י את התרגום בלבד.",
    messages: [{ role: "user", content: text }],
  });
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

// ---------- Assistant ----------

export async function assistantReply(context: string, history: { role: "user" | "assistant"; content: string }[]): Promise<string> {
  const c = getClient();
  const stream = c.beta.messages.stream({
    ...FALLBACK,
    model: env.anthropicModel,
    max_tokens: 16000,
    output_config: { effort: "medium" },
    system: [
      {
        type: "text",
        text: `את/ה העוזר/ת האישי/ת במערכת לאיתור מלגות והגשת בקשות לסטודנטים בישראל. ענה/י תמיד בעברית.
מקור האמת היחיד לגבי המשתמש הוא הפרופיל והמסמכים שמופיעים בהקשר. אל תמציא/י פרטים על המשתמש או על מלגות.
מותר לך: להסביר התאמה של מלגות, לנסח מכתבי מוטיבציה מבוססי פרופיל, להמליץ על סדר עדיפויות, להסביר תנאי זכאות, ולרכז משימות פתוחות.
אסור: להבטיח קבלת מלגה, לזייף מידע או חתימות, לייעץ לעקוף CAPTCHA או מנגנוני אבטחה.
אם חסר מידע — אמור/י זאת והצע/י להשלים אותו בפרופיל. כאשר את/ה מציע/ה מלגות נוספות שאינן ברשימה, ציין/י שיש לאמת אותן מול המקור.
פורמט: טקסט קצר וברור, רשימות עם תבליטים כשמתאים.`,
      },
      { type: "text", text: `ההקשר העדכני של המשתמש:\n${context}` },
    ],
    messages: history.map((m) => ({ role: m.role, content: m.content })),
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") return "לא אוכל לעזור בבקשה זו.";
  return msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}
