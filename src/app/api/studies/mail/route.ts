import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { userFromUploadToken } from "@/lib/upload-tokens";
import { ingestSonaMail, type MailMessage } from "@/lib/paid-studies/sona-mail";

/**
 * Emails from a university experiment system (Sona), sent by the user's assistant with an upload code.
 * Only study announcements are kept; account emails are dropped and credentials are redacted.
 */
export async function POST(req: Request) {
  const user = (await currentUser()) ?? (await userFromUploadToken(req.headers.get("authorization")));
  if (!user) return NextResponse.json({ error: "נדרשת התחברות או קוד העלאה בתוקף" }, { status: 401 });
  let messages: MailMessage[];
  try {
    const b = (await req.json()) as { messages?: unknown };
    if (!Array.isArray(b.messages)) throw new Error();
    messages = b.messages
      .filter((m): m is Record<string, unknown> => typeof m === "object" && m !== null)
      .map((m) => ({ id: String(m.id ?? ""), from: String(m.from ?? ""), subject: String(m.subject ?? ""), date: m.date ? String(m.date) : undefined, body: String(m.body ?? "").slice(0, 50_000) }))
      .filter((m) => m.id);
  } catch {
    return NextResponse.json({ error: "גוף הבקשה צריך להיות JSON עם רשימת messages" }, { status: 400 });
  }
  const r = await ingestSonaMail(user.id, messages);
  await audit(user.id, "studies.mail_ingest", "user", user.id, r);
  if (r.created) revalidatePath("/studies");
  return NextResponse.json(r);
}
