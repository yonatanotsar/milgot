import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { Alert, Card, CardTitle, Flash, Input, Label, LinkButton, PageHeader, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { changePasswordAction, saveSettingsAction, setAutoOpenAction, setPaidStudiesAction, setStandingAuthorizationAction } from "@/app/actions";
import { formatDateTime } from "@/lib/format";
import { env } from "@/lib/env";
import { InstallAppCard } from "@/components/pwa";
import { UploadCodeCard } from "@/components/upload-code";

const ACTIONS: Record<string, string> = {
  "auth.register": "הרשמה",
  "auth.login": "התחברות",
  "auth.login_failed": "ניסיון התחברות כושל",
  "auth.password_change": "שינוי סיסמה",
  "profile.update": "עדכון פרופיל",
  "document.upload": "העלאת מסמך",
  "document.upload_by_code": "העלאת מסמך באמצעות קוד העלאה",
  "upload_code.create": "יצירת קוד העלאה",
  "applications.refresh": "עדכון הבקשות הפתוחות",
  "upload_code.revoke": "ביטול קודי העלאה",
  "document.verify": "אימות מסמך",
  "document.reject": "סימון מסמך כלא תקין",
  "document.delete": "מחיקת מסמך",
  "document.download": "הורדת מסמך",
  "application.create": "פתיחת בקשה",
  "application.submit": "הגשת בקשה",
  "application.autosubmit.grant": "מתן אישור להגשה אוטומטית",
  "application.autosubmit.revoke": "ביטול אישור להגשה אוטומטית",
  "scholarship.add_url": "הוספת מלגה מקישור",
  "scholarship.create_manual": "הוספת מלגה ידנית",
  "scholarship.review": "בדיקה ידנית של מלגה",
  "discovery.run": "הפעלת סריקה",
  "discovery.source_add": "הוספת מקור סריקה",
  "settings.update": "עדכון הגדרות",
  "settings.autosubmit_all.grant": "מתן אישור כללי להגשה אוטומטית",
  "settings.autosubmit_all.revoke": "ביטול האישור הכללי להגשה אוטומטית",
  "settings.auto_open.enable": "הפעלת פתיחת בקשות אוטומטית",
  "settings.auto_open.disable": "כיבוי פתיחת בקשות אוטומטית",
  "settings.paid_studies.enable": "הפעלת ניסויים בתשלום",
  "settings.paid_studies.disable": "כיבוי ניסויים בתשלום",
  "studies.mail_ingest": "קריאת מיילים ממערכת הניסויים",
  "application.withdraw": "סימון בקשה כלא רלוונטית",
  "application.eligibility_confirm": "אישור תנאי זכאות",
  "application.mark_submitted": "סימון הגשה ידנית",
  "data.export": "ייצוא נתונים",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const logs = await db.select().from(auditLogs).where(eq(auditLogs.userId, user.id)).orderBy(desc(auditLogs.createdAt)).limit(50);
  return (
    <>
      <PageHeader title="הגדרות" />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-6">
        <InstallAppCard />
      </div>
      <Card id="automation" className="mb-6">
        <CardTitle>הגשה ופתיחת בקשות אוטומטית</CardTitle>
        <div className="space-y-5 text-sm">
          <section className="space-y-2">
            <h3 className="font-semibold text-slate-800">פתיחת בקשות למלגות מתאימות</h3>
            <p className="text-slate-600">
              אחרי כל סריקה המערכת תפתח ותכין בקשה לכל מלגה חדשה שתנאיה נבדקו ואת/ה לא נפסל/ת באף אחד מהם, כולל טיוטות לשאלות פתוחות. בקשה שנפתחה עדיין לא מוגשת.
            </p>
            <form action={setAutoOpenAction}>
              <input type="hidden" name="enable" value={user.autoOpenApplications ? "no" : "yes"} />
              {user.autoOpenApplications && <Alert tone="blue">פתיחת בקשות אוטומטית פעילה.</Alert>}
              <div className="mt-2">
                <SubmitButton variant="outline">{user.autoOpenApplications ? "כיבוי פתיחת בקשות אוטומטית" : "הפעלת פתיחת בקשות אוטומטית"}</SubmitButton>
              </div>
            </form>
          </section>
          <section className="space-y-2 border-t border-slate-100 pt-4">
            <h3 className="font-semibold text-slate-800">אישור כללי להגשה</h3>
            <p className="text-slate-600">במקום לאשר כל בקשה בנפרד, אפשר לאשר מראש שהמערכת תגיש בשמך כל בקשה שעומדת בכל אלה:</p>
            <ul className="list-inside list-disc space-y-1 text-slate-600">
              <li>כל תנאי המלגה נבדקו מול הפרופיל שלך ואת/ה עומד/ת בהם, או שאישרת אותם בעצמך;</li>
              <li>כל השדות מולאו מהפרופיל וכל המסמכים הנדרשים צורפו ואומתו;</li>
              <li>כל תשובה לשאלה פתוחה אושרה על ידך;</li>
              <li>אין בה התנדבות, או שהיקף ההתנדבות לא עולה על מה שהגדרת בפרופיל;</li>
              <li>הטופס מאפשר הגשה אוטומטית: בלי התחברות לחשבון ובלי CAPTCHA;</li>
              <li>המועד האחרון לא עבר.</li>
            </ul>
            <p className="text-slate-600">על כל הגשה תישלח אליך התראה עם צילום מסך של האישור מהאתר. אפשר לבטל את האישור בכל רגע.</p>
            {user.autoSubmitAll ? (
              <form action={setStandingAuthorizationAction} className="space-y-2">
                <input type="hidden" name="authorize" value="no" />
                <Alert tone="blue">
                  נתת אישור כללי להגשה{user.autoSubmitAllAt ? ` ב-${formatDateTime(user.autoSubmitAllAt)}` : ""}.
                  {user.standingDeclaration ? " כולל סימון הצהרה שהפרטים נכונים." : ""}
                </Alert>
                <SubmitButton variant="outline">ביטול האישור הכללי</SubmitButton>
              </form>
            ) : (
              <form action={setStandingAuthorizationAction} className="space-y-2">
                <input type="hidden" name="authorize" value="yes" />
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="confirm" required className="mt-1" />
                  <span>אני מאשר/ת למערכת להגיש בשמי, בלי לשאול אותי כל פעם, כל בקשה שעומדת בכל התנאים שלמעלה. הפרטים בפרופיל שלי נכונים ומעודכנים.</span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="declaration" className="mt-1" />
                  <span>
                    וגם לסמן בשמי בטפסים האלה הצהרה שהפרטים שמסרתי נכונים. הצהרות שמחייבות אותי למשהו נוסף, כמו התחייבות, הסכמה לתקנון או לתנאים, יישארו לאישורי האישי.
                  </span>
                </label>
                <SubmitButton variant="success">מתן אישור כללי להגשה</SubmitButton>
              </form>
            )}
          </section>
        </div>
      </Card>
      <Card id="studies" className="mb-6">
        <CardTitle>ניסויים בתשלום</CardTitle>
        <div className="space-y-2 text-sm">
          <p className="text-slate-600">
            הצגת ניסויים ומחקרים שמשלמים למשתתפים: מערכות הניסויים של האוניברסיטאות, מעבדות, פלטפורמות מחקר מקוונות וניסויים קליניים שמקבלים מתנדבים בריאים. המערכת בודקת כל מקור פעם ביום ושולחת התראה על ניסוי חדש. ההרשמה עצמה תמיד נעשית על ידך, באתר הרשמי.
          </p>
          <form action={setPaidStudiesAction} id="studies-form">
            <input type="hidden" name="enable" value={user.showPaidStudies ? "no" : "yes"} />
            {user.showPaidStudies && <Alert tone="blue">ניסויים בתשלום מוצגים בתפריט.</Alert>}
            <div className="mt-2">
              <SubmitButton variant="outline">{user.showPaidStudies ? "כיבוי ניסויים בתשלום" : "הפעלת ניסויים בתשלום"}</SubmitButton>
            </div>
          </form>
        </div>
      </Card>
      <div className="mb-6">
        <UploadCodeCard />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>התראות בדוא״ל</CardTitle>
          {!env.smtpConfigured && (
            <div className="mb-3">
              <Alert tone="amber">שרת דוא״ל (SMTP) אינו מוגדר — ההתראות מוצגות באפליקציה בלבד.</Alert>
            </div>
          )}
          <form action={saveSettingsAction} className="space-y-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="emailNotifications" defaultChecked={user.emailNotifications} /> שליחת התראות לכתובת <span className="ltr">{user.email}</span>
            </label>
            <div>
              <Label htmlFor="emailMinPriority">לשלוח בדוא״ל התראות בדרגת</Label>
              <Select id="emailMinPriority" name="emailMinPriority" defaultValue={user.emailMinPriority}>
                <option value="critical">קריטי בלבד</option>
                <option value="important">חשוב ומעלה</option>
                <option value="normal">כל ההתראות</option>
              </Select>
            </div>
            <SubmitButton variant="outline">שמירה</SubmitButton>
          </form>
        </Card>
        <Card>
          <CardTitle>שינוי סיסמה</CardTitle>
          <form action={changePasswordAction} className="space-y-3 text-sm">
            <div>
              <Label htmlFor="current">סיסמה נוכחית</Label>
              <Input id="current" name="current" type="password" required autoComplete="current-password" />
            </div>
            <div>
              <Label htmlFor="next">סיסמה חדשה (לפחות 10 תווים)</Label>
              <Input id="next" name="next" type="password" required minLength={10} autoComplete="new-password" />
            </div>
            <SubmitButton variant="outline">עדכון סיסמה</SubmitButton>
          </form>
        </Card>
        <Card>
          <CardTitle>הנתונים שלי</CardTitle>
          <p className="mb-3 text-sm text-slate-600">ייצוא כל המידע שלך (פרופיל, בקשות, התראות ורשימת מסמכים) לקובץ JSON.</p>
          <LinkButton href="/api/export" variant="outline" download>
            ייצוא נתונים
          </LinkButton>
        </Card>
        <Card>
          <CardTitle>יומן פעולות (50 אחרונות)</CardTitle>
          <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
            {logs.map((l) => (
              <li key={l.id} className="flex justify-between gap-2 border-b border-slate-50 py-1">
                <span>{ACTIONS[l.action] ?? "פעולת מערכת"}</span>
                <span className="text-xs text-slate-500">{formatDateTime(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
