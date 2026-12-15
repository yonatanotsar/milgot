import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applications, scholarships } from "@/lib/db/schema";
import { Card, Empty, LinkButton, PageHeader, Progress } from "@/components/ui";
import { StatusBadge, VolunteerBadge } from "@/components/badges";
import { APPLICATION_STATUS, APPLICATION_STATUS_ORDER } from "@/lib/i18n/he";
import { deadlineLabel, formatDateTime } from "@/lib/format";

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await db
    .select({ a: applications, s: scholarships })
    .from(applications)
    .innerJoin(scholarships, eq(applications.scholarshipId, scholarships.id))
    .where(eq(applications.userId, user.id))
    .orderBy(desc(applications.updatedAt));
  const counts = Object.fromEntries(APPLICATION_STATUS_ORDER.map((s) => [s, rows.filter((r) => r.a.status === s).length]));
  const list = sp.status ? rows.filter((r) => r.a.status === sp.status) : rows;
  return (
    <>
      <PageHeader title="הבקשות שלי" description="מעקב אחר כל הבקשות, לפי סטטוס. לכל מלגה נפתחת בקשה אחת בלבד." actions={<LinkButton href="/scholarships">חיפוש מלגות</LinkButton>} />
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/applications" className={`rounded-full px-3 py-1 ${!sp.status ? "bg-brand-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          הכול ({rows.length})
        </Link>
        {APPLICATION_STATUS_ORDER.filter((s) => counts[s]).map((s) => (
          <Link key={s} href={`/applications?status=${s}`} className={`rounded-full px-3 py-1 ${sp.status === s ? "bg-brand-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
            {APPLICATION_STATUS[s]} ({counts[s]})
          </Link>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty title="אין בקשות להצגה">התחילו בקשה מעמוד המלגות.</Empty>
      ) : (
        <div className="grid gap-3">
          {list.map(({ a, s }) => (
            <Card key={a.id} className="p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <Link href={`/applications/${a.id}`} className="font-semibold hover:text-brand-700">
                    {s.name}
                  </Link>
                  <p className="text-sm text-slate-600">
                    {s.organization} · {deadlineLabel(s.deadline)} · עודכנה {formatDateTime(a.updatedAt)}
                  </p>
                  {a.missing.length > 0 && <p className="text-xs text-amber-700">חסר: {a.missing.map((m) => m.labelHe).join(", ")}</p>}
                </div>
                <div className="flex items-center gap-3 md:w-80">
                  <VolunteerBadge category={s.volunteerCategory} />
                  <div className="flex-1">
                    <Progress value={a.completion} tone={a.completion === 100 ? "green" : "blue"} />
                  </div>
                  <span className="text-sm">{a.completion}%</span>
                  <StatusBadge status={a.status} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
