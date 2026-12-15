// Ready-made prompts for using Claude manually (in the Claude app, under the user's own subscription)
// when no API key is configured. Same rules as the automatic prompts: no fabrication, and identifying
// details (ID number, phone, address, bank) are never included — the profile passed in is already redacted.
import type { Profile } from "../profile";

const RULES = `כללים מחייבים:
- אל תמציא/י מידע. השתמש/י אך ורק בנתונים שמופיעים כאן.
- אם חסר מידע הדרוש לתשובה טובה, כתוב/י במקום המתאים [להשלמה: תיאור המידע החסר].
- כתוב/י בעברית תקנית.`;

export function essayPrompt(input: { question: string; maxWords?: number | null; scholarshipName: string; scholarshipDescription: string; profile: Profile }) {
  return `אני סטודנט/ית בישראל וממלא/ת בקשה למלגה. עזור/עזרי לי לנסח תשובה לשאלה הפתוחה.
${RULES}
- כתוב/י בגוף ראשון, בטון אישי וכן.
- החזר/י את טקסט התשובה בלבד, בלי הקדמה.

מלגה: ${input.scholarshipName}
תיאור המלגה: ${input.scholarshipDescription || "לא פורסם"}

השאלה: ${input.question}${input.maxWords ? `\nאורך מרבי: ${input.maxWords} מילים` : ""}

נתוני הפרופיל שלי:
${JSON.stringify(input.profile, null, 1)}`;
}

export function translatePrompt(input: { name: string; organization: string; text: string }) {
  return `תרגם/י לעברית את פרטי המלגה הבאה, והסבר/י בקצרה את דרישות הזכאות, המסמכים הנדרשים והאם נדרשת התנדבות (וכמה שעות, אם צוין).
${RULES}
- אם משהו לא כתוב בטקסט — כתוב/י "לא צוין" ואל תנחש/י.

מלגה: ${input.name} (${input.organization})

הטקסט המקורי:
${input.text}`;
}

export function assistantPrompt(context: string) {
  return `את/ה עוזר/ת אישי/ת למלגות עבור סטודנט/ית בישראל. הנתונים שלי מצורפים למטה: הם מקור האמת היחיד.
${RULES}
- אל תבטיח/י שאקבל מלגה, גם אם ההתאמה גבוהה.

${context}

השאלה שלי: `;
}

export function discoveryPrompt(profile: Profile) {
  return `חפש/י ברשת מלגות לסטודנטים בישראל שההרשמה אליהן פתוחה עכשיו או תיפתח בחודשים הקרובים, ושמתאימות לפרופיל שלי.
${RULES}
- החזר/י רק מלגות שמצאת בפועל באתר רשמי (מוסד אקדמי, קרן, עמותה, רשות מקומית או משרד ממשלתי). אל תמציא/י מלגות או קישורים.
- לכל מלגה כתוב/י שורה אחת: הקישור הישיר לעמוד המלגה, ואחריו בקצרה שם המלגה ולמה היא מתאימה לי.
- כלול/י גם מלגות שדורשות התנדבות וגם כאלה שלא, וציין/י זאת.
- עד 20 מלגות, מהמתאימות ביותר.

הפרופיל שלי:
${JSON.stringify(profile, null, 1)}`;
}
