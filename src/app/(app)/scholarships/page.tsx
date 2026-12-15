import { requireUser } from "@/lib/auth";
import { getScholarshipViews, type ScholarshipFilters, type ScholarshipView } from "@/lib/scholarships/views";
import { Button, Card, Empty, Flash, Input, Label, LinkButton, PageHeader, Select } from "@/components/ui";
import { ScholarshipCard } from "@/components/scholarship-card";
import { APPLICATION_STATUS, APPLICATION_STATUS_ORDER, VOLUNTEER_CATEGORY } from "@/lib/i18n/he";

type SP = Record<string, string | undefined>;

function Section({ title, description, views, id, tone }: { title: string; description: string; views: ScholarshipView[]; id: string; tone: string }) {
  return (
    <section id={id} className="mb-10">
      <div className={`mb-4 border-r-4 pr-3 ${tone}`}>
        <h2 className="text-xl font-bold">
          {title} <span className="text-base font-normal text-slate-500">({views.length})</span>
        </h2>
        <p className="text-sm text-slate-600">{description}</p>
      </div>
      {views.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {views.map((v) => (
            <ScholarshipCard key={v.s.id} v={v} />
          ))}
        </div>
      ) : (
        <Empty title="לא נמצאו מלגות בקטגוריה זו לפי הסינון הנוכחי" />
      )}
    </section>
  );
}

export default async function ScholarshipsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const num = (k: string) => (sp[k] ? Number(sp[k]) : undefined);
  const filters: ScholarshipFilters = {
    q: sp.q,
    minAmount: num("minAmount"),
    maxDays: num("maxDays"),
    minScore: num("minScore"),
    field: sp.field,
    institution: sp.institution,
    volunteer: sp.volunteer,
    appStatus: sp.appStatus,
    includeClosed: sp.closed === "1",
    sort: sp.sort,
  };
  const { views } = await getScholarshipViews(user.id, filters);
  const none = views.filter((v) => v.s.volunteerCategory === "none");
  const req = views.filter((v) => v.s.volunteerCategory === "required");
  const verify = views.filter((v) => v.s.volunteerCategory === "needs_verification");

  return (
    <>
      <PageHeader
        title="מלגות"
        description="חיפוש בעברית או באנגלית. המלגות מוצגות בשלוש קבוצות נפרדות שאינן מתערבבות: ללא התנדבות, עם התנדבות, וסיווג שדורש אימות."
        actions={<LinkButton href="/scholarships/new" variant="outline">הוספת מלגה ידנית</LinkButton>}
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Card className="mb-8">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Label htmlFor="q">חיפוש חופשי</Label>
            <Input id="q" name="q" defaultValue={sp.q} placeholder="למשל: הנדסה, חיילים משוחררים, engineering, excellence" />
          </div>
          <div>
            <Label htmlFor="minAmount">סכום מינימלי (₪)</Label>
            <Input id="minAmount" name="minAmount" type="number" min={0} step={500} defaultValue={sp.minAmount} />
          </div>
          <div>
            <Label htmlFor="maxDays">מועד אחרון בתוך</Label>
            <Select id="maxDays" name="maxDays" defaultValue={sp.maxDays ?? ""}>
              <option value="">כל מועד</option>
              <option value="7">7 ימים</option>
              <option value="14">14 ימים</option>
              <option value="30">30 ימים</option>
              <option value="90">3 חודשים</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="minScore">ציון התאמה מינימלי</Label>
            <Select id="minScore" name="minScore" defaultValue={sp.minScore ?? ""}>
              <option value="">הכול</option>
              <option value="30">30 ומעלה</option>
              <option value="50">50 ומעלה</option>
              <option value="75">75 ומעלה</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="field">תחום לימודים</Label>
            <Input id="field" name="field" defaultValue={sp.field} placeholder="למשל: מדעי המחשב" />
          </div>
          <div>
            <Label htmlFor="institution">מוסד לימודים</Label>
            <Input id="institution" name="institution" defaultValue={sp.institution} placeholder="למשל: הטכניון" />
          </div>
          <div>
            <Label htmlFor="volunteer">דרישת התנדבות</Label>
            <Select id="volunteer" name="volunteer" defaultValue={sp.volunteer ?? ""}>
              <option value="">הכול</option>
              {Object.entries(VOLUNTEER_CATEGORY).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="appStatus">סטטוס בקשה</Label>
            <Select id="appStatus" name="appStatus" defaultValue={sp.appStatus ?? ""}>
              <option value="">הכול</option>
              <option value="none">טרם הוגשה בקשה</option>
              {APPLICATION_STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {APPLICATION_STATUS[s]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="sort">מיון</Label>
            <Select id="sort" name="sort" defaultValue={sp.sort ?? "priority"}>
              <option value="priority">עדיפות מומלצת</option>
              <option value="score">ציון התאמה</option>
              <option value="amount">סכום</option>
              <option value="deadline">מועד אחרון</option>
              <option value="new">החדשות ביותר</option>
            </Select>
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="closed" value="1" defaultChecked={sp.closed === "1"} /> הצגת מלגות סגורות
          </label>
          <div className="flex gap-2 self-end sm:col-span-2 lg:col-span-1">
            <Button type="submit" className="flex-1">
              סינון
            </Button>
            <LinkButton href="/scholarships" variant="outline">
              ניקוי
            </LinkButton>
          </div>
        </form>
      </Card>
      {(!sp.volunteer || sp.volunteer === "none") && (
        <Section id="none" title="מלגות ללא התנדבות" description="מלגות שבמקור צוין במפורש שאין בהן חובת התנדבות, חונכות, הוראה או שעות פעילות." views={none} tone="border-emerald-500" />
      )}
      {(!sp.volunteer || sp.volunteer === "required") && (
        <Section id="required" title="מלגות עם התנדבות" description="מלגות המחייבות התנדבות, מעורבות חברתית, חונכות, סיוע לימודי או פעילות אחרת." views={req} tone="border-violet-500" />
      )}
      {(!sp.volunteer || sp.volunteer === "needs_verification") && (
        <Section id="verify" title="סיווג התנדבות דורש אימות" description="המקור אינו מבהיר אם נדרשת התנדבות. המערכת לא מנחשת — יש לבדוק מול הגורם המעניק ולעדכן את הסיווג." views={verify} tone="border-amber-500" />
      )}
    </>
  );
}
