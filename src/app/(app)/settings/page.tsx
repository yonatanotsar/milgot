import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { Alert, Card, CardTitle, Flash, Input, Label, LinkButton, PageHeader, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { changePasswordAction, saveSettingsAction } from "@/app/actions";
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
          <LinkButton href="/api/export" variant="outline">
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
