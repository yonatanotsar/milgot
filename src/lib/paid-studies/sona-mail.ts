// Reads study announcements that a university's Sona experiment system emails to the user, so that new
// paid studies show up in the app. Account emails (user name, password) are ignored and never stored, and
// any credential-looking line is removed from what is kept.
import { eq } from "drizzle-orm";
import { db } from "../db";
import { paidStudies } from "../db/schema";
import { notify } from "../notifications";
import { mentionsPay, payPhrase } from "./discover";

export interface MailMessage {
  id: string;
  from: string;
  subject: string;
  date?: string;
  body: string;
}

const INSTITUTIONS: Record<string, string> = {
  biu: "אוניברסיטת בר-אילן",
  tau: "אוניברסיטת תל אביב",
  "tau-psychology": "אוניברסיטת תל אביב",
  huji: "האוניברסיטה העברית",
  "ie-technion": "הטכניון",
  technion: "הטכניון",
  bgu: "אוניברסיטת בן-גוריון",
};

/** Emails about the account itself, or about a booking the user already made: not a study to show. */
const ACCOUNT = /מידע\s+אישי|סיסמ|שם\s+משתמש|password|user\s*name|login\s+information|account|חשבון|ביטול|cancel|reminder|תזכורת|אישור\s+הרשמה|sign-?up\s+confirmation|you\s+have\s+(been\s+)?(signed|registered)|נרשמת/i;
const ANNOUNCE = /ניסוי\s+חדש|ניסויים\s+חדשים|מחקר\s+חדש|זמנים\s+(פנויים|חדשים)|מועדים\s+(פנויים|חדשים)|new\s+(study|studies)|study\s+(has\s+been\s+)?(added|available)|timeslots?\s+(are\s+)?available|new\s+timeslots?|participants?\s+needed|דרושים\s+נבדקים/i;

function institutionFrom(text: string): { slug: string | null; name: string | null } {
  const m = /([a-z0-9-]+)(?:-admin)?@sona-systems\.net|https?:\/\/([a-z0-9-]+)\.sona-systems\.com/i.exec(text);
  const slug = (m?.[1] ?? m?.[2] ?? "").replace(/-admin$/, "").toLowerCase() || null;
  return { slug, name: slug ? (INSTITUTIONS[slug] ?? null) : null };
}

/** Removes anything that looks like a credential before the text is kept. */
export function redact(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => !/סיסמ|password|שם\s+משתמש|user\s*name|login\s*id/i.test(l))
    .join("\n")
    .replace(/(סיסמה|password)\s*[:：]\s*\S+/gi, "$1: ***");
}

function field(text: string, labels: string): string | null {
  const m = new RegExp(`(?:${labels})\\s*[:：]\\s*([^\\n]{2,160})`, "i").exec(text);
  return m ? m[1].trim() : null;
}

export interface SonaStudy {
  key: string;
  title: string;
  institution: string | null;
  payMentioned: boolean;
  payText: string | null;
  duration: string | null;
  location: string | null;
  online: boolean | null;
  signupUrl: string | null;
  description: string;
}

/** A study announcement from a Sona system, or null for anything else (account details, bookings, reminders). */
export function parseSonaMail(m: MailMessage): SonaStudy | null {
  const all = `${m.from}\n${m.subject}\n${m.body}`;
  if (!/sona-systems\.(net|com)/i.test(all)) return null;
  if (ACCOUNT.test(m.subject) || (!ANNOUNCE.test(all) && !/experiment_id=\d+/i.test(all))) return null;
  const body = redact(m.body);
  const inst = institutionFrom(all);
  const link = /https?:\/\/[a-z0-9-]+\.sona-systems\.com\/[^\s"'<>]*experiment_id=(\d+)[^\s"'<>]*/i.exec(body);
  const base = /https?:\/\/[a-z0-9-]+\.sona-systems\.com\/?/i.exec(body)?.[0] ?? (inst.slug ? `https://${inst.slug}.sona-systems.com/` : null);
  const title = field(body, "שם\\s+(?:ה)?ניסוי|שם\\s+(?:ה)?מחקר|study\\s+name|study\\s+title|title") ?? m.subject.replace(/^(re|fw|fwd)\s*:\s*/i, "").trim();
  const duration = field(body, "משך(?:\\s+(?:ה)?ניסוי)?|אורך|duration|length");
  const location = field(body, "מיקום|מקום|location|room");
  // Course credit ("Credits: 0.5", "קרדיט") is not payment; only a payment line or money wording counts.
  const payLine = field(body, "תשלום|תגמול\\s+כספי|payment|compensation");
  const pay = mentionsPay(body) || Boolean(payLine && (mentionsPay(payLine) || /\d/.test(payLine)));
  const online = /online|מקוון|אונליין|באינטרנט|zoom|זום/i.test(`${title}\n${location ?? ""}\n${body}`) ? true : location ? false : null;
  const key = link ? `sona:${inst.slug ?? "x"}:${link[1]}` : `sona-mail:${m.id}`;
  return {
    key,
    title: title.slice(0, 200),
    institution: inst.name,
    payMentioned: pay,
    payText: (payLine && /\d/.test(payLine) ? payLine : null) ?? (pay ? payPhrase(body) : null),
    duration,
    location,
    online,
    signupUrl: link?.[0] ?? base,
    description: body.replace(/\s+/g, " ").trim().slice(0, 600),
  };
}

/** Stores the studies found in the given emails and notifies the user about new ones. */
export async function ingestSonaMail(userId: string, messages: MailMessage[]): Promise<{ read: number; studies: number; created: number }> {
  let studies = 0;
  let created = 0;
  for (const m of messages.slice(0, 100)) {
    const s = parseSonaMail(m);
    if (!s) continue;
    studies++;
    const values = {
      kind: "sona",
      title: s.title,
      organization: s.institution ? `מערכת הניסויים — ${s.institution}` : "מערכת ניסויים (Sona)",
      institution: s.institution,
      audience: "students_of_institution",
      description: [s.duration && `משך: ${s.duration}`, s.description].filter(Boolean).join(" · "),
      payMentioned: s.payMentioned,
      payText: s.payText,
      online: s.online,
      location: s.location,
      infoUrl: s.signupUrl ?? "https://www.sona-systems.com/",
      signupUrl: s.signupUrl,
      status: "verified",
      lastError: null,
      checkedAt: new Date(),
      updatedAt: new Date(),
    };
    const existing = await db.query.paidStudies.findFirst({ where: eq(paidStudies.key, s.key) });
    if (existing) {
      await db.update(paidStudies).set(values).where(eq(paidStudies.id, existing.id));
      continue;
    }
    await db.insert(paidStudies).values({ key: s.key, ...values });
    created++;
    await notify({
      userId,
      priority: s.payMentioned ? "important" : "normal",
      type: "paid_study",
      title: `${s.payMentioned ? "ניסוי חדש בתשלום" : "ניסוי חדש"} במערכת הניסויים: ${s.title}`,
      body: [s.payText && `תשלום: ${s.payText}`, s.duration && `משך: ${s.duration}`, s.location].filter(Boolean).join(" · "),
      link: "/studies",
      dedupeKey: `paid_study:${s.key}`,
    });
  }
  return { read: messages.length, studies, created };
}
