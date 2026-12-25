import { and, desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { paidStudies, type PaidStudy } from "@/lib/db/schema";
import { ageFrom, getProfile } from "@/lib/profile";
import { Alert, Badge, Card, Empty, LinkButton, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { termsMatch } from "@/lib/scholarships/synonyms";

const KIND: Record<string, string> = { pool: "מערכת ניסויים", lab: "מעבדה", online: "מקוון", clinical: "ניסוי קליני", sona: "ניסוי במערכת הניסויים שלך" };
const AUDIENCE: Record<string, string> = {
  public: "פתוח לכולם",
  students: "לסטודנטים",
  students_of_institution: "לסטודנטים של המוסד",
  unknown: "קהל היעד לא צוין",
};

function StudyCard({ s, mine }: { s: PaidStudy; mine: boolean }) {
  return (
    <Card className={mine ? "ring-2 ring-brand-300" : ""}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge tone="purple">{KIND[s.kind] ?? s.kind}</Badge>
        {s.payMentioned ? <Badge tone="green">{s.payText ? `תשלום: ${s.payText}` : "בתשלום"}</Badge> : <Badge tone="gray">תשלום לא צוין</Badge>}
        <Badge tone={s.audience === "public" ? "teal" : "gray"}>
          {s.audience === "students_of_institution" && s.institution ? `לסטודנטים של ${s.institution}` : AUDIENCE[s.audience] ?? s.audience}
        </Badge>
        {mine && <Badge tone="blue">המוסד שלך</Badge>}
        {s.online && <Badge tone="blue">אפשר מהבית</Badge>}
      </div>
      <h3 className="user-content font-bold text-slate-900" dir="auto">
        {s.title}
      </h3>
      {s.organization && (
        <p className="user-content text-sm text-slate-600" dir="auto">
          {s.organization}
        </p>
      )}
      {s.location && (
        <p className="mt-1 text-sm text-slate-600">
          מיקום: <span className="user-content" dir="auto">{s.location}</span>
        </p>
      )}
      {s.description && (
        <p className="user-content mt-2 line-clamp-3 text-sm text-slate-500" dir="auto">
          {s.description}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {s.signupUrl && (
          <LinkButton href={s.signupUrl} external>
            להרשמה באתר הרשמי
          </LinkButton>
        )}
        <LinkButton href={s.infoUrl} variant="outline" external>
          לפרטים
        </LinkButton>
      </div>
      {s.checkedAt && <p className="mt-2 text-xs text-slate-400">נבדק לאחרונה: {formatDateTime(s.checkedAt)}</p>}
    </Card>
  );
}

function Grid({ rows, institution }: { rows: PaidStudy[]; institution?: string }) {
  const mine = (s: PaidStudy) => Boolean(institution && s.institution && (termsMatch(s.institution, institution) || s.institution.includes(institution) || institution.includes(s.institution)));
  const sorted = [...rows].sort((a, b) => Number(mine(b)) - Number(mine(a)));
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {sorted.map((s) => (
        <StudyCard key={s.id} s={s} mine={mine(s)} />
      ))}
    </div>
  );
}

export default async function StudiesPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const rows = await db.select().from(paidStudies).where(eq(paidStudies.status, "verified")).orderBy(desc(paidStudies.updatedAt));
  const unreachable = await db.select({ title: paidStudies.title, org: paidStudies.organization }).from(paidStudies).where(and(eq(paidStudies.status, "unreachable")));
  const age = ageFrom(profile.dateOfBirth);
  const gender = profile.gender === "male" || profile.gender === "female" ? profile.gender : null;
  // A trial is shown only when the profile does not rule it out (sex, age range as written in the registry).
  const fits = (r: PaidStudy) => (!r.sex || !gender || r.sex === gender) && (age === null || ((r.minAge === null || age >= r.minAge) && (r.maxAge === null || age <= r.maxAge)));
  const pools = rows.filter((r) => r.kind !== "clinical" && r.kind !== "sona" && r.payMentioned);
  const sona = rows.filter((r) => r.kind === "sona").sort((a, b) => Number(b.payMentioned) - Number(a.payMentioned));
  const trials = rows.filter((r) => r.kind === "clinical");
  const hiddenTrials = trials.filter((r) => !fits(r)).length;
  const trialsPaid = trials.filter((r) => fits(r) && r.payMentioned);
  const trialsOther = trials.filter((r) => fits(r) && !r.payMentioned);
  return (
    <>
      <PageHeader
        title="ניסויים בתשלום"
        description="מחקרים שמשלמים למשתתפים. המערכת פותחת כל מקור פעם ביום ומציגה רק מקורות שבדף שלהם כתוב שיש תשלום. ההרשמה נעשית על ידך באתר הרשמי; המערכת לא רושמת אותך לניסויים."
      />
      {!user.showPaidStudies && (
        <div className="mb-6">
          <Alert tone="amber">ניסויים בתשלום כבויים אצלך, ולכן לא תקבל/י התראות על ניסויים חדשים. אפשר להפעיל אותם בהגדרות.</Alert>
        </div>
      )}
      {sona.length > 0 && (
        <section className="mb-10">
          <div className="mb-4 border-r-4 border-violet-400 pr-3">
            <h2 className="text-xl font-bold">
              ניסויים חדשים ממערכת הניסויים שלך <span className="text-base font-normal text-slate-500">({sona.length})</span>
            </h2>
            <p className="text-sm text-slate-600">ניסויים שהמערכת של האוניברסיטה שלחה עליהם מייל. ניסויים בתשלום מופיעים ראשונים; נרשמים אליהם באתר המערכת.</p>
          </div>
          <Grid rows={sona} institution={profile.institution} />
        </section>
      )}
      <section className="mb-10">
        <div className="mb-4 border-r-4 border-brand-400 pr-3">
          <h2 className="text-xl font-bold">
            מערכות ניסויים, מעבדות ומחקרים מקוונים <span className="text-base font-normal text-slate-500">({pools.length})</span>
          </h2>
          <p className="text-sm text-slate-600">
            נרשמים פעם אחת למערכת הניסויים, ואז היא מציגה את הניסויים הפתוחים ושולחת עדכונים. בכל ניסוי כתובים התשלום, המשך והמקום.
          </p>
        </div>
        {pools.length ? <Grid rows={pools} institution={profile.institution} /> : <Empty title="עדיין לא אומתו מקורות. הבדיקה רצה פעם ביום." />}
      </section>
      <section className="mb-10">
        <div className="mb-4 border-r-4 border-emerald-400 pr-3">
          <h2 className="text-xl font-bold">
            ניסויים קליניים בתשלום למתנדבים בריאים <span className="text-base font-normal text-slate-500">({trialsPaid.length})</span>
          </h2>
          <p className="text-sm text-slate-600">
            {hiddenTrials > 0 && `${hiddenTrials} ניסויים לא מוצגים כי הם מיועדים לגיל או למגדר אחרים לפי הפרופיל שלך. `}
          </p>
          <p className="text-sm text-slate-600">ניסויים שמגייסים עכשיו בישראל, מתוך המאגר הרשמי <span className="ltr" dir="ltr">ClinicalTrials.gov</span>, שבתיאור שלהם כתוב שיש תשלום או החזר.</p>
        </div>
        <div className="mb-4">
          <Alert tone="amber" title="לפני ניסוי קליני">
            ניסוי קליני עלול לכלול תרופה, בדיקות או הליך רפואי. לפני הרשמה כדאי לקרוא את טופס ההסכמה עד הסוף, לשאול את צוות המחקר על הסיכונים ולהתייעץ עם רופא/ת המשפחה. אפשר להפסיק את ההשתתפות בכל שלב.
          </Alert>
        </div>
        {trialsPaid.length ? <Grid rows={trialsPaid} /> : <Empty title="כרגע לא נמצאו ניסויים קליניים בישראל שכתוב בהם במפורש שיש תשלום." />}
      </section>
      {trialsOther.length > 0 && (
        <details className="mb-10">
          <summary className="cursor-pointer text-lg font-bold">
            ניסויים קליניים שמקבלים מתנדבים בריאים, בלי פרטי תשלום ({trialsOther.length})
          </summary>
          <p className="my-3 text-sm text-slate-600">בתיאור של הניסויים האלה לא כתוב אם יש תשלום. אפשר לשאול את צוות המחקר.</p>
          <Grid rows={trialsOther} />
        </details>
      )}
      <Card>
        <h2 className="mb-2 font-bold">על הכיסוי</h2>
        <p className="text-sm text-slate-600">
          זו לא רשימה של כל הניסויים בארץ. הרבה ניסויים מתפרסמים רק בתוך מערכות הניסויים של האוניברסיטאות (שדורשות התחברות), בלוחות מודעות בקמפוס או בקבוצות ברשתות החברתיות. המערכת בודקת את המקורות שהיא מכירה ואת המאגר הרשמי של ניסויים קליניים.
        </p>
        {unreachable.length > 0 && (
          <p className="mt-2 text-sm text-slate-500">
            מקורות שלא נפתחו בבדיקה האחרונה ולכן לא מוצגים: {unreachable.map((u) => u.org || u.title).join(" · ")}.
          </p>
        )}
      </Card>
    </>
  );
}
