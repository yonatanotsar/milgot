import nodemailer from "nodemailer";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { notifications, users } from "./db/schema";
import { env } from "./env";
import type { NotificationPriority } from "./types";
import { PRIORITY } from "./i18n/he";

const RANK: Record<NotificationPriority, number> = { normal: 0, important: 1, critical: 2 };

export interface NotifyInput {
  userId: string;
  priority: NotificationPriority;
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** Notifications with the same key are created only once per user. */
  dedupeKey?: string;
}

export async function notify(input: NotifyInput) {
  const [row] = await db
    .insert(notifications)
    .values({ ...input, body: input.body ?? "" })
    .onConflictDoNothing()
    .returning();
  if (!row) return null; // duplicate
  const user = await db.query.users.findFirst({ where: eq(users.id, input.userId) });
  if (user?.emailNotifications && RANK[input.priority] >= RANK[(user.emailMinPriority as NotificationPriority) ?? "important"]) {
    const status = await sendEmail(user.email, `[${PRIORITY[input.priority]}] ${input.title}`, input.body ?? "", input.link);
    await db.update(notifications).set({ emailStatus: status }).where(eq(notifications.id, row.id));
  }
  return row;
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendEmail(to: string, subject: string, body: string, link?: string): Promise<string> {
  const url = link ? `${env.appUrl}${link}` : env.appUrl;
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
<h2 style="margin:0 0 12px">${escapeHtml(subject)}</h2>
<p style="white-space:pre-line">${escapeHtml(body)}</p>
<p><a href="${url}">מעבר לאפליקציה</a></p></div>`;
  if (!env.smtpConfigured) {
    console.log(`[email:skipped] SMTP לא מוגדר. אל: ${to} | ${subject}`);
    return "skipped";
  }
  try {
    transporter ??= nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
    await transporter.sendMail({ from: process.env.SMTP_FROM ?? "מלגות <no-reply@example.com>", to, subject, text: `${body}\n\n${url}`, html });
    return "sent";
  } catch (err) {
    console.error("[email] send failed", err);
    return "failed";
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function unreadCount(userId: string) {
  const rows = await db.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  return rows.length;
}
