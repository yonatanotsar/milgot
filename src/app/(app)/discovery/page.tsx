import { desc } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { discoveryRuns, discoverySources, scholarships } from "@/lib/db/schema";
import { Alert, Badge, Card, CardTitle, Empty, Flash, Input, Label, PageHeader, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { addSourceAction, deleteSourceAction, runDiscoveryAction, toggleSourceAction } from "@/app/actions";
import { formatDateTime } from "@/lib/format";
import { aiAvailable } from "@/lib/ai/claude";

export default async function DiscoveryPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const [sources, runs, all] = await Promise.all([
    db.select().from(discoverySources).orderBy(desc(discoverySources.createdAt)),
    db.select().from(discoveryRuns).orderBy(desc(discoveryRuns.startedAt)).limit(10),
    db.select({ id: scholarships.id, isSample: scholarships.isSample }).from(scholarships),
  ]);
  const ai = aiAvailable();
  return (
    <>
      <PageHeader
        title="איתור מלגות"
        description="ניהול מקורות הסריקה. הסריקה רצה אוטומטית פעם ביום (דרך תהליך הרקע) וניתן להפעיל אותה ידנית."
        actions={
          <form action={runDiscoveryAction}>
            <SubmitButton pendingText="סורק… (עשוי להימשך מספר דקות)">הפעלת סריקה עכשיו</SubmitButton>
          </form>
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-6 space-y-3">
        <Alert tone="blue" title="על הכיסוי">
          במאגר {all.length} מלגות ({all.filter((x) => x.isSample).length} מהן נתוני דוגמה). המאגר כולל רק מלגות שנמצאו במקורות המוגדרים כאן — אין לראות בו רשימה מלאה של כל המלגות בישראל. מומלץ להוסיף מקורות נוספים (דיקנאט הסטודנטים במוסד שלך, הרשות המקומית, קרנות).
        </Alert>
        {!ai && (
          <Alert tone="amber" title="חיפוש מלגות בכל האינטרנט אינו פעיל">
            מקורות מסוג &quot;שאילתת חיפוש&quot; דורשים חיבור בתשלום לשירות ה-AI, ולכן הם לא נסרקים כרגע. מקורות מסוג &quot;עמוד אינטרנט&quot; נסרקים כל יום גם בלי זה —
            הוסיפו כאן את הכתובות של דפי המלגות שרלוונטיים לכם, למשל דף המלגות של דיקנאט הסטודנטים במוסד שלכם, של הרשות המקומית ושל קרנות שאתם מכירים.
          </Alert>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="text-lg font-semibold">מקורות ({sources.length})</h2>
          {sources.length === 0 && <Empty title="לא הוגדרו מקורות" />}
          {sources.map((s) => (
            <Card key={s.id} className="p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{s.name}</span>
                    <Badge tone={s.kind === "search" ? "purple" : s.kind === "feed" ? "teal" : "blue"}>
                      {s.kind === "search" ? "שאילתת חיפוש" : s.kind === "feed" ? "פיד התראות" : "עמוד אינטרנט"}
                    </Badge>
                    <Badge tone={s.enabled ? "green" : "gray"}>{s.enabled ? "פעיל" : "מושבת"}</Badge>
                  </div>
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="ltr block truncate text-sm text-brand-700 underline">
                      {s.url}
                    </a>
                  )}
                  {s.query && s.kind === "search" && <p dir="auto" className="user-content text-sm text-slate-600">״{s.query}״</p>}
                  {s.query && s.kind === "page" && <p className="text-sm text-slate-600">נבדקים רק קישורים לעמודי מלגה בודדים</p>}
                  <p className="text-xs text-slate-500">
                    ריצה אחרונה: {formatDateTime(s.lastRunAt, "טרם רץ")} {s.lastStatus && `· ${s.lastStatus}`}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <form action={runDiscoveryAction}>
                    <input type="hidden" name="sourceId" value={s.id} />
                    <SubmitButton variant="outline" className="px-3 py-1 text-xs" pendingText="סורק…">
                      סריקה
                    </SubmitButton>
                  </form>
                  <form action={toggleSourceAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="enabled" value={String(!s.enabled)} />
                    <SubmitButton variant="ghost" className="px-3 py-1 text-xs">
                      {s.enabled ? "השבתה" : "הפעלה"}
                    </SubmitButton>
                  </form>
                  <form action={deleteSourceAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <SubmitButton variant="ghost" className="px-3 py-1 text-xs text-red-600" confirm="להסיר את המקור?">
                      הסרה
                    </SubmitButton>
                  </form>
                </div>
              </div>
            </Card>
          ))}
        </div>
        <div className="space-y-6">
          <Card>
            <CardTitle>הוספת מקור</CardTitle>
            <form action={addSourceAction} className="space-y-3 text-sm">
              <div>
                <Label htmlFor="kind">סוג</Label>
                <Select id="kind" name="kind" defaultValue="page">
                  <option value="page">עמוד אינטרנט: מלגה אחת או רשימת מלגות</option>
                  <option value="feed">פיד התראות (למשל התראות Google)</option>
                  <option value="search">שאילתת חיפוש ברשת (דורש חיבור AI)</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="name">שם</Label>
                <Input id="name" name="name" placeholder="למשל: מלגות דיקנאט הסטודנטים" />
              </div>
              <div>
                <Label htmlFor="url">כתובת (לעמוד אינטרנט או לפיד)</Label>
                <Input id="url" name="url" type="url" placeholder="https://" />
              </div>
              <div>
                <Label htmlFor="query">שאילתה (לחיפוש)</Label>
                <Input id="query" name="query" placeholder="למשל: מלגות למהנדסים 2027" />
              </div>
              <SubmitButton variant="outline">הוספה</SubmitButton>
            </form>
          </Card>
          <Card>
            <CardTitle>חיפוש בכל האינטרנט בחינם: התראות Google</CardTitle>
            <ol className="list-decimal space-y-1 pr-5 text-sm text-slate-700">
              <li>
                היכנסו ל-<span className="ltr">google.com/alerts</span> (שירות ההתראות של Google) וכתבו נושא, למשל: <span className="font-medium">מלגות לסטודנטים</span>.
              </li>
              <li>
                פתחו את האפשרויות (<span className="ltr">Show options</span>), ובשדה אופן המסירה (<span className="ltr">Deliver to</span>) בחרו &quot;פיד&quot; (
                <span className="ltr">RSS feed</span>). אחר כך צרו את ההתראה (<span className="ltr">Create Alert</span>).
              </li>
              <li>ליד ההתראה יופיע סמל של פיד (<span className="ltr">RSS</span>). לחיצה ארוכה עליו ← &quot;העתקת כתובת הקישור&quot;.</li>
              <li>כאן למעלה: סוג &quot;פיד התראות&quot;, הדביקו את הכתובת ולחצו &quot;הוספה&quot;.</li>
            </ol>
            <p className="mt-2 text-xs text-slate-500">
              בכל סריקה יומית המערכת תעבור על הדפים החדשים ש-Google מצא ותוסיף רק דפים שמתארים מלגה בפועל. אפשר ליצור כמה התראות, למשל לפי תחום לימודים או אוכלוסייה.
            </p>
          </Card>
          <Card>
            <CardTitle>סריקות אחרונות</CardTitle>
            {runs.length === 0 ? (
              <p className="text-sm text-slate-500">טרם בוצעו סריקות.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {runs.map((r) => (
                  <li key={r.id}>
                    <p className="font-medium">
                      {formatDateTime(r.startedAt)} · {r.trigger === "scheduled" ? "מתוזמנת" : "ידנית"}
                    </p>
                    <p className="text-slate-600">
                      {r.status === "running" ? "רצה כעת…" : `${r.created} חדשות, ${r.updated} עודכנו`}
                    </p>
                    {r.log.length > 0 && (
                      <details>
                        <summary className="cursor-pointer text-xs text-brand-700">יומן</summary>
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{r.log.join("\n")}</pre>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
