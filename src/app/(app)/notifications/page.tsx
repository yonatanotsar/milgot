import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifications } from "@/lib/db/schema";
import { Card, Empty, Flash, PageHeader } from "@/components/ui";
import { PriorityBadge } from "@/components/badges";
import { SubmitButton } from "@/components/submit-button";
import { markAllReadAction, markNotificationReadAction } from "@/app/actions";
import { formatDateTime } from "@/lib/format";

const ORDER = { critical: 0, important: 1, normal: 2 } as Record<string, number>;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; filter?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  let rows = await db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(300);
  if (sp.filter === "unread") rows = rows.filter((r) => !r.read);
  const sorted = [...rows].sort((a, b) => Number(a.read) - Number(b.read) || ORDER[a.priority] - ORDER[b.priority]);
  return (
    <>
      <PageHeader
        title="התראות"
        description="קריטי: מועד אחרון קרוב או מידע דחוף שחסר · חשוב: מלגה רלוונטית חדשה או בקשה שממתינה לך · רגיל: עדכונים כלליים"
        actions={
          <form action={markAllReadAction}>
            <SubmitButton variant="outline">סימון הכול כנקרא</SubmitButton>
          </form>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-4 flex gap-2 text-sm">
        <a href="/notifications" className={`rounded-full px-3 py-1 ${!sp.filter ? "bg-brand-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          הכול
        </a>
        <a href="/notifications?filter=unread" className={`rounded-full px-3 py-1 ${sp.filter === "unread" ? "bg-brand-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          שלא נקראו
        </a>
      </div>
      {sorted.length === 0 ? (
        <Empty title="אין התראות" />
      ) : (
        <div className="space-y-2">
          {sorted.map((n) => (
            <Card key={n.id} className={`p-4 ${n.read ? "opacity-70" : "border-r-4 " + (n.priority === "critical" ? "border-r-red-500" : n.priority === "important" ? "border-r-amber-500" : "border-r-slate-300")}`}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={n.priority} />
                    <span className="text-xs text-slate-500">{formatDateTime(n.createdAt)}</span>
                    {n.emailStatus === "sent" && <span className="text-xs text-slate-500">· נשלח גם בדוא״ל</span>}
                  </div>
                  <p className="mt-1 font-semibold">{n.title}</p>
                  {n.body && <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{n.body}</p>}
                </div>
                <form action={markNotificationReadAction} className="shrink-0">
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="link" value={n.link ?? ""} />
                  <SubmitButton variant={n.link ? "primary" : "ghost"} className="px-3 py-1 text-xs">
                    {n.link ? "פתיחה" : "סימון כנקרא"}
                  </SubmitButton>
                </form>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
