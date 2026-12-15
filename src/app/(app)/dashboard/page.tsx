import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { amountForTotals, getScholarshipViews } from "@/lib/scholarships/views";
import { Alert, Card, CardTitle, Empty, LinkButton, PageHeader, Progress, Stat } from "@/components/ui";
import { ScholarshipCard } from "@/components/scholarship-card";
import { PriorityBadge, StatusBadge } from "@/components/badges";
import { formatDateTime, formatMoney, deadlineLabel } from "@/lib/format";
import { profileCompleteness } from "@/lib/profile";
import { isPreSubmission, aggregateMissing } from "@/lib/applications/compute";
import { db } from "@/lib/db";
import { notifications } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { aiAvailable } from "@/lib/ai/claude";

export default async function Dashboard() {
  const user = await requireUser();
  const { views, profile } = await getScholarshipViews(user.id, { includeClosed: true });
  const open = views.filter((v) => v.s.status !== "closed");
  const qualify = open.filter((v) => v.eligibility.score >= 60 && !v.eligibility.hasBlockingUnmet);
  const apps = views.filter((v) => v.application);
  const inProgress = apps.filter((v) => isPreSubmission(v.application!.status));
  const submitted = apps.filter((v) => ["submitted", "under_review", "accepted"].includes(v.application!.status));
  const noVol = open.filter((v) => v.s.volunteerCategory === "none");
  const withVol = open.filter((v) => v.s.volunteerCategory === "required");
  const verify = open.filter((v) => v.s.volunteerCategory === "needs_verification");
  const potential = qualify.reduce((sum, v) => sum + amountForTotals(v.s), 0);
  const comp = profileCompleteness(profile);
  const missing = aggregateMissing(inProgress.map((v) => ({ id: v.application!.id, scholarshipName: v.s.name, missing: v.application!.missing })));
  const urgent = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), eq(notifications.read, false)))
    .orderBy(desc(notifications.createdAt))
    .limit(5);
  const topNoVol = noVol.filter((v) => !v.eligibility.hasBlockingUnmet).slice(0, 3);
  const topVol = withVol.filter((v) => !v.eligibility.hasBlockingUnmet).slice(0, 3);

  return (
    <>
      <PageHeader
        title={`שלום${profile.fullName ? `, ${profile.fullName.split(" ")[0]}` : ""}`}
        description="סיכום מצב המלגות והבקשות שלך"
        actions={
          <>
            <LinkButton href="/scholarships">לכל המלגות</LinkButton>
            <LinkButton href="/missing" variant="outline">
              מידע חסר ({missing.length})
            </LinkButton>
          </>
        }
      />
      {comp.percent < 100 && (
        <Card className="mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1">
              <p className="font-medium">השלמת הפרופיל: {comp.percent}%</p>
              <p className="text-sm text-slate-600">ככל שהפרופיל מלא יותר — כך ההתאמה מדויקת יותר והבקשות ממולאות אוטומטית. חסר: {comp.missing.slice(0, 5).join(", ")}{comp.missing.length > 5 ? "…" : ""}</p>
              <div className="mt-2 max-w-md">
                <Progress value={comp.percent} tone={comp.percent < 50 ? "amber" : "blue"} />
              </div>
            </div>
            <LinkButton href="/profile">השלמת פרופיל</LinkButton>
          </div>
        </Card>
      )}
      {!aiAvailable() && (
        <div className="mb-6">
          <Alert tone="blue" title="עזרה בכתיבה דרך Claude">
            <p>
              האוטומציה פועלת במלואה: סריקה יומית של דפי המלגות שהוספת, בדיקת זכאות, מילוי טפסים, הגשה לאחר אישורך ותזכורות על מועדים.
            </p>
            <p className="mt-2">
              לכתיבת תשובות לשאלות פתוחות, לתרגום מלגות שפורסמו באנגלית ולשאלות מורכבות, השתמשו בכפתורים &quot;כתיבה בעזרת Claude&quot;: הכפתור מכין הנחיה מוכנה
              (בלי ת״ז, טלפון או פרטי בנק), פותח את Claude במסגרת המנוי שלכם, ואת התשובה מדביקים בחזרה לבקשה.
            </p>
            <p className="mt-2">
              כדי למצוא יותר מלגות, הוסיפו את דפי המלגות של המוסד שלכם ושל הרשות המקומית במסך{" "}
              <Link href="/discovery" className="font-medium underline">
                מקורות הסריקה
              </Link>
              .
            </p>
          </Alert>
        </div>
      )}
      <section className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="מלגות שהתגלו" value={views.length} hint={`${open.length} פתוחות או עתידיות`} />
        <Stat label="מלגות שאני כנראה זכאי/ת להן" value={qualify.length} hint="ציון התאמה 60 ומעלה" tone="green" />
        <Stat label="בקשות בתהליך" value={inProgress.length} tone="amber" />
        <Stat label="בקשות שהוגשו" value={submitted.length} tone="teal" />
        <Stat label="מלגות ללא התנדבות" value={noVol.length} tone="green" />
        <Stat label="מלגות עם התנדבות" value={withVol.length} tone="purple" />
        <Stat label="סיווג התנדבות דורש אימות" value={verify.length} tone="amber" />
        <Stat label="פוטנציאל מימון (מלגות מתאימות)" value={formatMoney(potential)} hint="הערכה בלבד, בשקלים" tone="blue" />
      </section>

      <div className="mb-8 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle>בקשות בתהליך</CardTitle>
          {inProgress.length === 0 ? (
            <Empty title="אין בקשות פתוחות">בחרו מלגה מתאימה ולחצו על &quot;הגשת בקשה&quot; — המערכת תמלא את מה שאפשר אוטומטית.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {inProgress.map((v) => (
                <li key={v.application!.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <Link href={`/applications/${v.application!.id}`} className="font-medium hover:text-brand-700">
                      {v.s.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {deadlineLabel(v.s.deadline)} · {v.application!.missing.length ? `${v.application!.missing.length} פריטים חסרים` : "ללא חוסרים"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 sm:w-64">
                    <Progress value={v.application!.completion} tone={v.application!.completion === 100 ? "green" : "blue"} />
                    <span className="w-10 text-sm">{v.application!.completion}%</span>
                    <StatusBadge status={v.application!.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <CardTitle className="mb-0">התראות חדשות</CardTitle>
            <Link href="/notifications" className="text-sm text-brand-700 underline">
              הכול
            </Link>
          </div>
          {urgent.length === 0 ? (
            <p className="text-sm text-slate-500">אין התראות חדשות.</p>
          ) : (
            <ul className="space-y-3">
              {urgent.map((n) => (
                <li key={n.id} className="text-sm">
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={n.priority} />
                    <span className="text-xs text-slate-500">{formatDateTime(n.createdAt)}</span>
                  </div>
                  <Link href={n.link ?? "/notifications"} className="mt-1 block font-medium hover:text-brand-700">
                    {n.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">מלגות ללא התנדבות — המומלצות ביותר</h2>
          <Link href="/scholarships?volunteer=none" className="text-sm text-brand-700 underline">
            לכל המלגות ללא התנדבות ({noVol.length})
          </Link>
        </div>
        {topNoVol.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{topNoVol.map((v) => <ScholarshipCard key={v.s.id} v={v} />)}</div>
        ) : (
          <Empty title="אין כרגע מלגות מתאימות ללא התנדבות" />
        )}
      </section>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-bold">מלגות עם התנדבות — המומלצות ביותר</h2>
          <Link href="/scholarships?volunteer=required" className="text-sm text-brand-700 underline">
            לכל המלגות עם התנדבות ({withVol.length})
          </Link>
        </div>
        {topVol.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{topVol.map((v) => <ScholarshipCard key={v.s.id} v={v} />)}</div>
        ) : (
          <Empty title="אין כרגע מלגות מתאימות עם התנדבות" />
        )}
      </section>
    </>
  );
}
