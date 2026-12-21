import { DateInput } from "@/components/date-input";
import { notFound } from "next/navigation";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { scholarshipChanges, scholarships } from "@/lib/db/schema";
import { getScholarshipViews } from "@/lib/scholarships/views";
import { monetaryVerdict } from "@/lib/scholarships/monetary";
import { Alert, Badge, Card, CardTitle, Flash, Input, Label, LinkButton, PageHeader, Select, Textarea } from "@/components/ui";
import { SampleBadge, ScoreBadge, StatusBadge, VolunteerBadge } from "@/components/badges";
import { SubmitButton } from "@/components/submit-button";
import { analyzeFormAction, reviewScholarshipAction, startApplicationAction, translateScholarshipAction } from "@/app/actions";
import { AUTOMATION, DIFFICULTY, DOCUMENT_TYPES, SCHOLARSHIP_STATUS, VOLUNTEER_CATEGORY } from "@/lib/i18n/he";
import { deadlineLabel, formatAmountRange, formatDate, formatDateTime } from "@/lib/format";
import { describeCriterion } from "@/lib/scholarships/eligibility";
import { effectiveFields } from "@/lib/applications/compute";
import { aiAvailable } from "@/lib/ai/claude";
import { pendingJob } from "@/lib/automation/queue";
import { CopyToClaude } from "@/components/copy-to-claude";
import { translatePrompt } from "@/lib/ai/manual-prompts";
import type { AutomationSupport, Difficulty, ScholarshipStatus } from "@/lib/types";

const OUTCOME = {
  met: { icon: "✓", cls: "text-emerald-700", label: "מתקיים" },
  unmet: { icon: "✗", cls: "text-red-700", label: "לא מתקיים" },
  unknown: { icon: "?", cls: "text-amber-700", label: "חסר מידע בפרופיל" },
  verify: { icon: "?", cls: "text-amber-700", label: "דורש אימות" },
} as const;

const tri = (v: boolean | null) => (v === true ? "כן" : v === false ? "לא" : "לא צוין");

export default async function ScholarshipPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await db.query.scholarships.findFirst({ where: eq(scholarships.id, id) });
  if (!s) notFound();
  const { views } = await getScholarshipViews(user.id, { includeClosed: true });
  const v = views.find((x) => x.s.id === id)!;
  const analyzing = !!(await pendingJob("analyze_form", id));
  const changes = await db.select().from(scholarshipChanges).where(eq(scholarshipChanges.scholarshipId, id)).orderBy(desc(scholarshipChanges.createdAt));
  const e = v.eligibility;
  const money = monetaryVerdict(s);
  const fields = effectiveFields(s);

  return (
    <>
      <PageHeader
        title={s.name}
        description={
          <>
            <span dir="auto" className="user-content">{s.organization}</span>
            {s.nameOriginal && s.nameOriginal !== s.name && <span className="ltr mr-2 text-slate-500">({s.nameOriginal})</span>}
          </>
        }
        actions={
          v.application ? (
            <LinkButton href={`/applications/${v.application.id}`}>מעבר לבקשה ({v.application.completion}%)</LinkButton>
          ) : (
            <form action={startApplicationAction}>
              <input type="hidden" name="scholarshipId" value={s.id} />
              <SubmitButton pendingText="מכין בקשה…" disabled={s.status === "closed"}>
                הגשת בקשה
              </SubmitButton>
            </form>
          )
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-4 flex flex-wrap gap-2">
        <ScoreBadge score={e.score} blocking={e.hasBlockingUnmet} />
        <VolunteerBadge category={s.volunteerCategory} />
        <StatusBadge status={v.application?.status} />
        <Badge tone="gray">{SCHOLARSHIP_STATUS[s.status as ScholarshipStatus]}</Badge>
        {s.isSample && <SampleBadge />}
        {s.verified ? <Badge tone="green">אומתה ידנית מול המקור</Badge> : <Badge tone="gray">לא אומתה ידנית</Badge>}
        {s.sourceConfirmed && <Badge tone="teal">הפרטים הושוו לטקסט המקור</Badge>}
        {money.verdict === "not_money" && <Badge tone="amber">כנראה לא מלגה כספית</Badge>}
      </div>
      {money.verdict !== "money" && (
        <div className="mb-4">
          <Alert tone="amber">
            {money.reasonHe}. לכן האפליקציה לא תפתח ולא תגיש לה בקשה מעצמה, גם עם האישור הכללי. אם בכל זאת מעניין אותך, אפשר לפתוח בקשה ידנית.
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>פרטי המלגה</CardTitle>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">סכום</dt>
                <dd className="font-medium">{formatAmountRange(s.amountMin, s.amountMax, s.currency, s.amountText)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">מועד אחרון</dt>
                <dd className="font-medium">
                  {formatDate(s.deadline)} {s.deadline && <span className="text-slate-500">({deadlineLabel(s.deadline)})</span>}
                </dd>
              </div>
              {s.opensAt && (
                <div>
                  <dt className="text-slate-500">פתיחת ההרשמה</dt>
                  <dd>{formatDate(s.opensAt)}</dd>
                </div>
              )}
              {s.recurrence && (
                <div>
                  <dt className="text-slate-500">תדירות</dt>
                  <dd>{s.recurrence}</dd>
                </div>
              )}
              <div>
                <dt className="text-slate-500">רמת קושי משוערת של ההגשה</dt>
                <dd>{DIFFICULTY[s.difficulty as Difficulty]}</dd>
              </div>
              <div>
                <dt className="text-slate-500">אופן הגשה</dt>
                <dd>{AUTOMATION[s.automationSupport as AutomationSupport]}</dd>
              </div>
            </dl>
            <p className="mt-4 whitespace-pre-line text-sm leading-7 text-slate-800">{s.description || "לא נמצא תיאור."}</p>
            {s.originalLanguage !== "he" && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
                <p className="text-slate-600">המלגה פורסמה במקור באנגלית. התיאור והדרישות מוצגים בעברית ככל האפשר.</p>
                {!aiAvailable() && (s.descriptionOriginal || s.description) && (
                  <div className="mt-2">
                    <CopyToClaude label="תרגום והסבר בעזרת Claude" prompt={translatePrompt({ name: s.name, organization: s.organization, text: s.descriptionOriginal || s.description })} hint="מעתיק את הטקסט המקורי עם הנחיה לתרגום ולהסבר הדרישות, ופותח את Claude." />
                  </div>
                )}
                {aiAvailable() && (
                  <form action={translateScholarshipAction} className="mt-2">
                    <input type="hidden" name="id" value={s.id} />
                    <SubmitButton variant="outline" pendingText="מתרגם…">
                      תרגום מחדש לעברית
                    </SubmitButton>
                  </form>
                )}
                {s.descriptionOriginal && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-brand-700">הצגת הטקסט המקורי</summary>
                    <p className="ltr mt-2 whitespace-pre-line text-left text-xs text-slate-600">{s.descriptionOriginal}</p>
                  </details>
                )}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                עמוד המקור הרשמי ↗
              </a>
              {s.applicationUrl && s.applicationUrl !== s.sourceUrl && (
                <a href={s.applicationUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                  עמוד ההגשה ↗
                </a>
              )}
            </div>
          </Card>

          <Card>
            <CardTitle>בדיקת זכאות</CardTitle>
            <Alert tone={e.hasBlockingUnmet ? "red" : e.score >= 60 ? "green" : "amber"}>
              {e.summaryHe} ציון ההתאמה הוא הערכה בלבד ואינו מבטיח קבלת המלגה.
            </Alert>
            {e.results.length > 0 && (
              <ul className="mt-4 space-y-2">
                {e.results.map((r, i) => {
                  const o = OUTCOME[r.outcome];
                  return (
                    <li key={i} className="flex gap-3 rounded-lg border border-slate-100 p-3 text-sm">
                      <span className={`text-lg font-bold ${o.cls}`}>{o.icon}</span>
                      <div>
                        <p className="font-medium">
                          {describeCriterion(r.criterion)} {r.criterion.required === false && <Badge tone="gray">רשות</Badge>}
                        </p>
                        <p className={o.cls}>
                          {o.label}: {r.explanationHe}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {e.results.some((r) => r.outcome === "unknown") && (
              <p className="mt-3 text-sm">
                <Link href="/profile" className="text-brand-700 underline">
                  השלמת הפרטים החסרים בפרופיל
                </Link>{" "}
                תשפר את דיוק ההתאמה.
              </p>
            )}
          </Card>

          <Card>
            <CardTitle>מה נדרש בבקשה</CardTitle>
            <ul className="space-y-1 text-sm">
              {fields.map((f) => (
                <li key={f.key} className="flex items-center gap-2">
                  <span className="text-slate-400">•</span>
                  <span>{f.type === "file" && f.documentType ? `מסמך: ${DOCUMENT_TYPES[f.documentType] ?? f.labelHe}` : f.type === "essay" ? `שאלה פתוחה: ${f.labelHe}` : f.labelHe}</span>
                  {f.required ? <Badge tone="blue">חובה</Badge> : <Badge tone="gray">רשות</Badge>}
                </li>
              ))}
            </ul>
            {v.missingDocuments.length > 0 && <p className="mt-3 text-sm text-amber-700">מסמכים שטרם הועלו: {v.missingDocuments.join(", ")}</p>}
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
              <p>
                <span className="font-medium">ניתוח טופס ההגשה הרשמי: </span>
                {s.automationNote ?? "טרם נותח. הניתוח פותח את דף ההגשה, מזהה את השדות ומתאים אותם לפרופיל שלך."}
              </p>
              {analyzing && <p className="mt-2 text-amber-700">⏳ הניתוח בתור ויסתיים בדקות הקרובות. תתקבל התראה בסיום.</p>}
              {s.applicationUrl && !analyzing && (
                <form action={analyzeFormAction} className="mt-2">
                  <input type="hidden" name="scholarshipId" value={s.id} />
                  <SubmitButton variant="outline" pendingText="מנתח את הטופס…">
                    ניתוח טופס ההגשה
                  </SubmitButton>
                </form>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardTitle>התנדבות</CardTitle>
            <p className="mb-3">
              <VolunteerBadge category={s.volunteerCategory} />
            </p>
            {s.volunteerCategory === "required" && (
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">שעות נדרשות</dt>
                  <dd>{s.volunteerHours ?? "לא צוין"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">סוג ההתנדבות</dt>
                  <dd>{s.volunteerType ?? "לא צוין"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">משך המחויבות</dt>
                  <dd>{s.volunteerDuration ?? "לא צוין"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">מיקום</dt>
                  <dd>{s.volunteerLocation ?? "לא צוין"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">גמישות</dt>
                  <dd>{tri(s.volunteerFlexible)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">אפשרות התנדבות מרחוק</dt>
                  <dd>{tri(s.volunteerRemote)}</dd>
                </div>
              </dl>
            )}
            <p className="mt-3 text-xs text-slate-500">נימוק הסיווג: {s.classificationReason ?? "לא צוין"}</p>
          </Card>

          <Card>
            <details>
              <summary className="cursor-pointer font-semibold">בדיקה ועדכון ידני של המלגה</summary>
              <p className="mt-2 text-xs text-slate-500">לאחר בדיקה מול המקור הרשמי ניתן לתקן את הסיווג ולסמן את המלגה כמאומתת.</p>
              <form action={reviewScholarshipAction} className="mt-3 space-y-3 text-sm">
                <input type="hidden" name="id" value={s.id} />
                <div>
                  <Label htmlFor="volunteerCategory">סיווג התנדבות</Label>
                  <Select id="volunteerCategory" name="volunteerCategory" defaultValue={s.volunteerCategory}>
                    {Object.entries(VOLUNTEER_CATEGORY).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="volunteerHours">שעות</Label>
                    <Input id="volunteerHours" name="volunteerHours" type="number" defaultValue={s.volunteerHours ?? ""} />
                  </div>
                  <div>
                    <Label htmlFor="amount">סכום</Label>
                    <Input id="amount" name="amount" type="number" defaultValue={s.amountMax ?? ""} />
                  </div>
                </div>
                <div>
                  <Label htmlFor="volunteerType">סוג ההתנדבות</Label>
                  <Input id="volunteerType" name="volunteerType" defaultValue={s.volunteerType ?? ""} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="volunteerDuration">משך</Label>
                    <Input id="volunteerDuration" name="volunteerDuration" defaultValue={s.volunteerDuration ?? ""} />
                  </div>
                  <div>
                    <Label htmlFor="volunteerLocation">מיקום</Label>
                    <Input id="volunteerLocation" name="volunteerLocation" defaultValue={s.volunteerLocation ?? ""} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["volunteerFlexible", "volunteerRemote"] as const).map((k) => (
                    <div key={k}>
                      <Label htmlFor={k}>{k === "volunteerFlexible" ? "גמישות" : "מרחוק"}</Label>
                      <Select id={k} name={k} defaultValue={s[k] === true ? "yes" : s[k] === false ? "no" : ""}>
                        <option value="">לא צוין</option>
                        <option value="yes">כן</option>
                        <option value="no">לא</option>
                      </Select>
                    </div>
                  ))}
                </div>
                <div>
                  <Label htmlFor="deadline">מועד אחרון</Label>
                  <DateInput id="deadline" name="deadline" defaultValue={s.deadline ? formatDate(s.deadline) : ""} />
                </div>
                <div>
                  <Label htmlFor="classificationReason">נימוק / מקור</Label>
                  <Textarea id="classificationReason" name="classificationReason" defaultValue={s.classificationReason ?? ""} className="min-h-16" />
                </div>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="verified" defaultChecked={s.verified} /> בדקתי את הפרטים מול המקור הרשמי
                </label>
                <SubmitButton variant="outline">שמירה</SubmitButton>
              </form>
            </details>
          </Card>

          <Card>
            <CardTitle>היסטוריית שינויים</CardTitle>
            <p className="mb-2 text-xs text-slate-500">
              התגלתה: {formatDateTime(s.discoveredAt)} · נבדקה לאחרונה: {formatDateTime(s.lastCheckedAt)}
            </p>
            {changes.length ? (
              <ul className="space-y-1 text-sm">
                {changes.map((c) => (
                  <li key={c.id}>
                    <span className="text-slate-500">{formatDate(c.createdAt)}:</span> {c.summary}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">לא זוהו שינויים בדרישות.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
