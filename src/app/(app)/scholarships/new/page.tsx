import { DateInput } from "@/components/date-input";
import { requireUser } from "@/lib/auth";
import { Card, CardTitle, Flash, Input, Label, PageHeader, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { addFromUrlAction, addFromUrlsAction, createManualScholarshipAction } from "@/app/actions";
import { CopyToClaude } from "@/components/copy-to-claude";
import { discoveryPrompt } from "@/lib/ai/manual-prompts";
import { getProfile, redactForAi } from "@/lib/profile";
import { DOCUMENT_TYPES, VOLUNTEER_CATEGORY, DIFFICULTY } from "@/lib/i18n/he";
import { aiAvailable } from "@/lib/ai/claude";

export default async function NewScholarshipPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const safeProfile = redactForAi(await getProfile(user.id));
  return (
    <>
      <PageHeader title="הוספת מלגה" description="מצאת מלגה בעצמך? הוסיפו אותה מקישור או ידנית. לכל מלגה נשמר המקור הרשמי." />
      <Flash ok={sp.ok} err={sp.err} />
      <Card className="mb-6">
        <CardTitle>חיפוש מלגות בעזרת Claude</CardTitle>
        <ol className="mb-3 list-decimal space-y-1 pr-5 text-sm text-slate-700">
          <li>לחצו על הכפתור: הוא מעתיק הנחיה עם הפרופיל שלכם (בלי ת״ז, טלפון, כתובת או פרטי בנק) ופותח את Claude.</li>
          <li>הדביקו ב-Claude ושלחו. ‏Claude יחפש ברשת ויחזיר רשימת קישורים למלגות.</li>
          <li>העתיקו את כל התשובה והדביקו אותה בתיבה למטה. המערכת תבדוק כל קישור מול העמוד עצמו ותוסיף רק מלגות אמיתיות.</li>
        </ol>
        <CopyToClaude label="חיפוש מלגות בעזרת Claude" prompt={discoveryPrompt(safeProfile)} hint="מומלץ פעם בשבוע או שבועיים." />
        <form action={addFromUrlsAction} className="mt-4 space-y-3">
          <Label htmlFor="urls">הדביקו כאן את התשובה של Claude (או כל רשימת קישורים)</Label>
          <Textarea id="urls" name="urls" required className="min-h-32" placeholder="אפשר להדביק את כל הטקסט — הקישורים יזוהו לבד (עד 20)" />
          <SubmitButton pendingText="בודק את הקישורים… (עשוי לקחת דקה)">הוספת המלגות מהקישורים</SubmitButton>
        </form>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>הוספה מקישור</CardTitle>
          <p className="mb-3 text-sm text-slate-600">
            המערכת תקרא את העמוד, תחלץ את פרטי המלגה {aiAvailable() ? "באמצעות AI ותתרגם לעברית במידת הצורך" : "באמצעות כללים בסיסיים"}, ותסווג את דרישת ההתנדבות. פרטים שלא ניתן לאמת בטקסט המקור לא יישמרו.
          </p>
          <form action={addFromUrlAction} className="space-y-3">
            <div>
              <Label htmlFor="url">כתובת עמוד המלגה</Label>
              <Input id="url" name="url" type="url" required placeholder="https://" />
            </div>
            <SubmitButton pendingText="קורא את העמוד…">הוספה</SubmitButton>
          </form>
        </Card>
        <Card>
          <CardTitle>הוספה ידנית</CardTitle>
          <form action={createManualScholarshipAction} className="space-y-3 text-sm">
            <div>
              <Label htmlFor="name">שם המלגה *</Label>
              <Input id="name" name="name" required />
            </div>
            <div>
              <Label htmlFor="organization">הגורם המעניק</Label>
              <Input id="organization" name="organization" />
            </div>
            <div>
              <Label htmlFor="sourceUrl">כתובת המקור הרשמי *</Label>
              <Input id="sourceUrl" name="sourceUrl" type="url" required placeholder="https://" />
            </div>
            <div>
              <Label htmlFor="applicationUrl">כתובת טופס ההגשה</Label>
              <Input id="applicationUrl" name="applicationUrl" type="url" placeholder="https://" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <Label htmlFor="amount">סכום</Label>
                <Input id="amount" name="amount" type="number" min={0} />
              </div>
              <div>
                <Label htmlFor="currency">מטבע</Label>
                <Select id="currency" name="currency" defaultValue="ILS">
                  <option value="ILS">₪ שקל</option>
                  <option value="USD">$ דולר</option>
                  <option value="EUR">€ אירו</option>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="deadline">מועד אחרון</Label>
              <DateInput id="deadline" name="deadline" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="volunteerCategory">התנדבות</Label>
                <Select id="volunteerCategory" name="volunteerCategory" defaultValue="needs_verification">
                  {Object.entries(VOLUNTEER_CATEGORY).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="volunteerHours">שעות התנדבות</Label>
                <Input id="volunteerHours" name="volunteerHours" type="number" min={0} />
              </div>
            </div>
            <div>
              <Label htmlFor="description">תיאור</Label>
              <Textarea id="description" name="description" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="minGpa">ממוצע מינימלי</Label>
                <Input id="minGpa" name="minGpa" type="number" min={0} max={100} />
              </div>
              <div>
                <Label htmlFor="difficulty">קושי ההגשה</Label>
                <Select id="difficulty" name="difficulty" defaultValue="medium">
                  {Object.entries(DIFFICULTY).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="fieldsOfStudy">תחומי לימוד (מופרדים בפסיק)</Label>
              <Input id="fieldsOfStudy" name="fieldsOfStudy" />
            </div>
            <div>
              <Label htmlFor="otherCriteria">תנאים נוספים (תנאי בכל שורה)</Label>
              <Textarea id="otherCriteria" name="otherCriteria" className="min-h-16" />
            </div>
            <div>
              <Label htmlFor="essays">שאלות פתוחות בטופס (שאלה בכל שורה)</Label>
              <Textarea id="essays" name="essays" className="min-h-16" />
            </div>
            <fieldset>
              <legend className="mb-1 font-medium text-slate-700">מסמכים נדרשים</legend>
              <div className="grid grid-cols-2 gap-1">
                {Object.entries(DOCUMENT_TYPES).map(([k, v]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name="requiredDocuments" value={k} /> {v}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="verified" /> הפרטים נבדקו מול המקור הרשמי
            </label>
            <SubmitButton>שמירת המלגה</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
