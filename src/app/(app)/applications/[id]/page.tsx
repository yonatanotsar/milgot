import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applicationEvents, applications, documents, scholarships } from "@/lib/db/schema";
import { Alert, Badge, Card, CardTitle, Flash, Input, Label, LinkButton, PageHeader, Progress, Select, Textarea } from "@/components/ui";
import { StatusBadge, VolunteerBadge, SampleBadge } from "@/components/badges";
import { SubmitButton } from "@/components/submit-button";
import {
  approveDraftAction,
  confirmEligibilityAction,
  withdrawApplicationAction,
  markManualAction,
  prepareAction,
  regenerateDraftAction,
  setAutoSubmitAction,
  setOutcomeAction,
  submitAction,
  updateAnswerAction,
  verifyDocumentAction,
} from "@/app/actions";
import { canSubmit, effectiveFields, eligibilityCheckItem, isPreSubmission, missingSummaryHe } from "@/lib/applications/compute";
import { evaluateEligibility } from "@/lib/scholarships/eligibility";
import { ACTOR, AUTOMATION, DOCUMENT_STATUS, DOCUMENT_TYPES } from "@/lib/i18n/he";
import { daysUntil, deadlineLabel, formatAmountRange, formatDate, formatDateTime } from "@/lib/format";
import { lastJob } from "@/lib/automation/queue";
import { CopyToClaude } from "@/components/copy-to-claude";
import { essayPrompt } from "@/lib/ai/manual-prompts";
import { aiAvailable } from "@/lib/ai/claude";
import { getProfile, redactForAi } from "@/lib/profile";
import type { AnswerSource, AutomationSupport, DocumentStatus } from "@/lib/types";

const SOURCE: Record<AnswerSource, { label: string; tone: "blue" | "teal" | "amber" | "purple" }> = {
  profile: { label: "מהפרופיל", tone: "blue" },
  document: { label: "ממסמך", tone: "teal" },
  draft: { label: "טיוטה", tone: "amber" },
  user: { label: "הוזן ידנית", tone: "purple" },
  standing: { label: "לפי האישור הכללי שלך", tone: "purple" },
};

export default async function ApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const a = await db.query.applications.findFirst({ where: and(eq(applications.id, id), eq(applications.userId, user.id)) });
  if (!a) notFound();
  const s = (await db.query.scholarships.findFirst({ where: eq(scholarships.id, a.scholarshipId) }))!;
  const docs = await db.select().from(documents).where(eq(documents.userId, user.id));
  const events = await db.select().from(applicationEvents).where(eq(applicationEvents.applicationId, a.id)).orderBy(desc(applicationEvents.createdAt));
  const fields = effectiveFields(s);
  const opensIn = daysUntil(s.opensAt);
  const open = isPreSubmission(a.status);
  const userCheck = canSubmit(a, s, "user_click");
  const submitJob = await lastJob("submit", a.id);
  const aiOn = aiAvailable();
  const safeProfile = aiOn ? null : redactForAi(await getProfile(user.id));
  const autoCheck = canSubmit(a, s, "auto");
  const docById = new Map(docs.map((d) => [d.id, d]));
  const back = `/applications/${a.id}`;
  const profileForElig = await getProfile(user.id);
  const elig = evaluateEligibility(s.criteria, profileForElig);
  const unmet = elig.results.filter((r) => r.outcome === "unmet" && r.criterion.required !== false);
  const eligCheck = eligibilityCheckItem(a.id, elig.results, a.eligibilityConfirmedHash);

  return (
    <>
      <PageHeader
        title={s.name}
        description={
          <>
            <Link href={`/scholarships/${s.id}`} className="underline">
              {s.organization || "לפרטי המלגה"}
            </Link>{" "}
            · {formatAmountRange(s.amountMin, s.amountMax, s.currency, s.amountText)} · מועד אחרון: {formatDate(s.deadline)} ({deadlineLabel(s.deadline)})
          </>
        }
        actions={
          open && (
            <form action={prepareAction}>
              <input type="hidden" name="appId" value={a.id} />
              <SubmitButton variant="outline" pendingText="מעדכן…">
                עדכון מהפרופיל והמסמכים
              </SubmitButton>
            </form>
          )
        }
      />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={a.status} />
        <VolunteerBadge category={s.volunteerCategory} />
        <Badge tone="gray">{AUTOMATION[s.automationSupport as AutomationSupport]}</Badge>
        {s.isSample && <SampleBadge />}
        {a.eligibilityScore !== null && <Badge tone="blue">התאמה משוערת {a.eligibilityScore}/100 (אינה מבטיחה קבלה)</Badge>}
      </div>
      <Card className="mb-6">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-medium">התקדמות הבקשה</span>
          <span>{a.completion}%</span>
        </div>
        <Progress value={a.completion} tone={a.completion === 100 ? "green" : "blue"} />
        {open && unmet.length > 0 && (
          <div className="mt-4">
            <Alert tone="red" title="נראה שאינך עומד/ת בתנאי המלגה">
              <ul className="list-disc pr-5">
                {unmet.map((r, i) => (
                  <li key={i}>{r.explanationHe}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm">אם הפרטים בפרופיל שגויים — יש לתקן אותם. אחרת, אפשר לסמן את הבקשה כלא רלוונטית.</p>
            </Alert>
          </div>
        )}
        {open && eligCheck.item && (
          <div className="mt-4">
            <Alert tone="amber" title="יש לבדוק את תנאי המלגה">
              <p>את התנאים האלה האפליקציה לא יכולה לבדוק בעצמה. קראו אותם בעמוד המלגה ואשרו רק אם אתם עומדים בהם:</p>
              <ul className="mt-2 list-disc pr-5">
                {eligCheck.texts.map((t, i) => (
                  <li key={i} dir="auto" className="user-content">
                    {t}
                  </li>
                ))}
              </ul>
              {s.sourceUrl && (
                <a href={s.applicationUrl ?? s.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-brand-700 underline">
                  לעמוד המלגה
                </a>
              )}
              <form action={confirmEligibilityAction} className="mt-3 space-y-2">
                <input type="hidden" name="appId" value={a.id} />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm" className="mt-1" />
                  <span>בדקתי בעמוד המלגה, ואני עומד/ת בכל התנאים האלה</span>
                </label>
                <SubmitButton variant="outline">אישור התנאים</SubmitButton>
              </form>
            </Alert>
          </div>
        )}
        {open && a.missing.length > 0 && (
          <div className="mt-4">
            <Alert tone="amber" title="נדרשת השלמה">
              <p className="whitespace-pre-line">{missingSummaryHe(s.name, a.completion, a.missing)}</p>
            </Alert>
          </div>
        )}
        {a.lastError && open && (
          <div className="mt-4">
            <Alert tone="red" title="שגיאה בניסיון ההגשה האחרון">
              {a.lastError}
            </Alert>
          </div>
        )}
        {!open && (
          <div className="mt-4">
            <Alert tone="green" title="הבקשה הוגשה">
              {a.submittedAt && <>תאריך הגשה: {formatDateTime(a.submittedAt)}. </>}
              {a.submissionMethod === "manual" ? "ההגשה בוצעה ידנית." : a.submissionMethod ? "ההגשה בוצעה אוטומטית לאחר אישורך." : ""}
              {a.submissionReference && <> מספר אסמכתא: <span className="ltr">{a.submissionReference}</span></>}
            </Alert>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>שדות הבקשה</CardTitle>
            <p className="mb-4 text-sm text-slate-600">שדות מולאו רק ממידע שהזנת בעצמך או ממסמכים שאימתת. שום פרט לא הומצא.</p>
            <ul className="divide-y divide-slate-100">
              {fields
                .filter((f) => f.type !== "essay")
                .map((f) => {
                  const ans = a.answers[f.key];
                  const doc = ans?.documentId ? docById.get(ans.documentId) : undefined;
                  return (
                    <li key={f.key} className="py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{f.type === "file" && f.documentType ? DOCUMENT_TYPES[f.documentType] ?? f.labelHe : f.labelHe}</span>
                        {f.required ? <Badge tone="blue">חובה</Badge> : <Badge tone="gray">רשות</Badge>}
                        {ans && <Badge tone={SOURCE[ans.source].tone}>{SOURCE[ans.source].label}</Badge>}
                        {ans?.verified ? <Badge tone="green">מאומת</Badge> : ans ? <Badge tone="amber">לא מאומת</Badge> : f.required ? <Badge tone="red">חסר</Badge> : null}
                      </div>
                      {f.type === "file" ? (
                        <div className="mt-2 text-sm">
                          {doc ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <a href={`/api/documents/${doc.id}`} dir="auto" className="user-content text-brand-700 underline" target="_blank">
                                {doc.fileName}
                              </a>
                              <span className="text-slate-500">({DOCUMENT_STATUS[doc.status as DocumentStatus]})</span>
                              {doc.status === "uploaded" && open && (
                                <form action={verifyDocumentAction} className="flex flex-wrap items-center gap-2">
                                  <input type="hidden" name="id" value={doc.id} />
                                  <input type="hidden" name="decision" value="verify" />
                                  <input type="hidden" name="back" value={back} />
                                  <label className="flex items-center gap-1 text-xs">
                                    <input type="checkbox" name="confirm" required /> בדקתי שהמסמך נכון, עדכני ושייך לי
                                  </label>
                                  <SubmitButton variant="success" className="px-3 py-1 text-xs">
                                    אימות המסמך
                                  </SubmitButton>
                                </form>
                              )}
                            </div>
                          ) : (
                            open && (
                              <Link href={`/documents?type=${f.documentType}&back=${encodeURIComponent(back)}#upload`} className="text-brand-700 underline">
                                העלאת המסמך
                              </Link>
                            )
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 text-sm">
                          {ans ? <p dir="auto" className="user-content whitespace-pre-line text-slate-800">{f.type === "checkbox" ? (ans.value === "true" ? "✓ אושר" : "לא אושר") : ans.value}</p> : <p className="text-slate-400">אין ערך</p>}
                          {open && (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-xs text-brand-700">{ans ? "עריכה" : "הזנת ערך"}</summary>
                              <form action={updateAnswerAction} className="mt-2 flex flex-col gap-2 sm:flex-row">
                                <input type="hidden" name="appId" value={a.id} />
                                <input type="hidden" name="fieldKey" value={f.key} />
                                {f.type === "checkbox" ? (
                                  <label className="flex items-center gap-2">
                                    <input type="checkbox" name="value" value="true" defaultChecked={ans?.value === "true"} /> {f.labelHe}
                                  </label>
                                ) : f.options?.length ? (
                                  <Select name="value" defaultValue={ans?.value}>
                                    {f.options.map((o) => (
                                      <option key={o}>{o}</option>
                                    ))}
                                  </Select>
                                ) : f.type === "textarea" ? (
                                  <Textarea name="value" defaultValue={ans?.value} />
                                ) : (
                                  <Input name="value" defaultValue={ans?.value} />
                                )}
                                <SubmitButton variant="outline" className="shrink-0">
                                  שמירה
                                </SubmitButton>
                              </form>
                              {f.profileKey && <p className="mt-1 text-xs text-slate-500">טיפ: עדכון בפרופיל יחול על כל הבקשות.</p>}
                            </details>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          </Card>

          {fields.some((f) => f.type === "essay") && (
            <Card>
              <CardTitle>שאלות פתוחות</CardTitle>
              <p className="mb-4 text-sm text-slate-600">
                הטיוטות נכתבו על בסיס הפרופיל המאומת שלך בלבד. חלקים המסומנים [להשלמה] דורשים מידע ממך. אף טיוטה לא תוגש ללא אישורך.
              </p>
              <div className="space-y-6">
                {fields
                  .filter((f) => f.type === "essay")
                  .map((f) => {
                    const ans = a.answers[f.key];
                    const approved = ans && (ans.source === "user" || ans.approved);
                    return (
                      <div key={f.key} className="rounded-lg border border-slate-200 p-4">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <p className="font-medium">{f.question ?? f.labelHe}</p>
                          {f.maxWords && <Badge tone="gray">עד {f.maxWords} מילים</Badge>}
                          {ans ? approved ? <Badge tone="green">אושר</Badge> : <Badge tone="amber">טיוטה ממתינה לאישור</Badge> : <Badge tone="red">חסר</Badge>}
                        </div>
                        {open ? (
                          <>
                            <form action={approveDraftAction} className="space-y-2">
                              <input type="hidden" name="appId" value={a.id} />
                              <input type="hidden" name="fieldKey" value={f.key} />
                              <Textarea name="value" defaultValue={ans?.value ?? ""} className="min-h-48 leading-7" />
                              <p className="text-xs text-slate-500">{ans ? `${ans.value.split(/\s+/).filter(Boolean).length} מילים` : ""}</p>
                              <SubmitButton variant="success">{approved ? "שמירת שינויים" : "אישור הנוסח"}</SubmitButton>
                            </form>
                            {safeProfile && (
                              <div className="mt-3">
                                <CopyToClaude
                                  prompt={essayPrompt({ question: f.question ?? f.labelHe, maxWords: f.maxWords, scholarshipName: s.name, scholarshipDescription: s.description, profile: safeProfile })}
                                />
                              </div>
                            )}
                            <form action={regenerateDraftAction} className="mt-2">
                              <input type="hidden" name="appId" value={a.id} />
                              <input type="hidden" name="fieldKey" value={f.key} />
                              <SubmitButton variant="ghost" className="px-2 text-xs" pendingText="כותב טיוטה…" confirm="הטיוטה הנוכחית תוחלף. להמשיך?">
                                יצירת טיוטה חדשה
                              </SubmitButton>
                            </form>
                          </>
                        ) : (
                          <p dir="auto" className="user-content whitespace-pre-line text-sm leading-7">{ans?.value}</p>
                        )}
                      </div>
                    );
                  })}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {open && (
            <Card id="submit">
              <CardTitle>אישור והגשה</CardTitle>
              {submitJob && (submitJob.status === "queued" || submitJob.status === "running") ? (
                <Alert tone="blue">
                  ⏳ {submitJob.status === "running" ? "ההגשה מתבצעת עכשיו באתר המלגה." : "הבקשה אושרה ונמצאת בתור ההגשה."} היא תוגש אוטומטית בדקות הקרובות, ותישלח אליך התראה בסיום.
                  רענן/י את הדף כדי לראות את הסטטוס העדכני.
                </Alert>
              ) : userCheck.ok && a.approvedAt && s.automationSupport !== "auto" ? (
                <div className="space-y-3 text-sm">
                  <Alert tone="blue">
                    אישרת את הבקשה. אתר המלגה לא מאפשר הגשה אוטומטית, ולכן השלב הבא הוא להגיש אותה בעצמך באתר המלגה, לפי ההנחיות שבכרטיס &quot;הגשה ידנית מודרכת&quot;.
                  </Alert>
                  <a
                    href={s.applicationUrl ?? s.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full rounded-md bg-brand-600 px-4 py-2 text-center font-medium text-white hover:bg-brand-700"
                  >
                    פתיחת דף ההגשה הרשמי ↗
                  </a>
                  <a href="#manual" className="block text-center text-brand-700 underline">
                    להנחיות ולסימון &quot;הגשתי&quot;
                  </a>
                </div>
              ) : userCheck.ok ? (
                <>
                  {opensIn !== null && opensIn > 0 && (
                    <div className="mb-3">
                      <Alert tone="amber">
                        ההגשה עוד לא נפתחה. היא צפויה להיפתח ב-{formatDate(s.opensAt)}. נשלח לך תזכורת שבוע לפני ובפתיחה.
                      </Alert>
                    </div>
                  )}
                  <Alert tone="green">
                    {s.automationSupport !== "auto" && fields.length === 0
                      ? "כל מה שאפשר להכין כאן מוכן. ההגשה עצמה נעשית רק באתר הרשמי של המלגה."
                      : "הבקשה מלאה ומאומתת ומוכנה להגשה."}
                  </Alert>
                  <form action={submitAction} className="mt-3 space-y-3 text-sm">
                    <input type="hidden" name="appId" value={a.id} />
                    <label className="flex items-start gap-2">
                      <input type="checkbox" name="confirm" required className="mt-1" />
                      <span>עברתי על כל פרטי הבקשה, המידע נכון ומדויק, ואני מאשר/ת את הגשתה בשמי.</span>
                    </label>
                    <SubmitButton className="w-full" variant="success" pendingText="מגיש…">
                      {s.automationSupport === "auto" ? "אישור והגשה אוטומטית" : "אישור והכנה להגשה ידנית"}
                    </SubmitButton>
                  </form>
                </>
              ) : (
                <div className="text-sm">
                  <p className="mb-2 font-medium text-slate-700">לפני ההגשה יש להשלים:</p>
                  <ul className="list-inside list-disc space-y-1 text-slate-600">
                    {userCheck.reasons.slice(0, 8).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          {open && (
            <Card>
              <CardTitle>הגשה אוטומטית</CardTitle>
              <p className="mb-3 text-sm text-slate-600">
                ניתן לאשר מראש שהמערכת תגיש את הבקשה בעצמה <b>רק</b> כאשר כל המידע זמין ומאומת, כל המסמכים צורפו וכל הטיוטות אושרו. המערכת לעולם לא עוקפת CAPTCHA ולא מתחברת לחשבונות בשמך.
              </p>
              {a.autoSubmitAuthorized ? (
                <form action={setAutoSubmitAction} className="space-y-2">
                  <input type="hidden" name="appId" value={a.id} />
                  <input type="hidden" name="authorize" value="no" />
                  <Alert tone="blue">אישרת הגשה אוטומטית לבקשה זו.</Alert>
                  <SubmitButton variant="outline">ביטול האישור</SubmitButton>
                </form>
              ) : (
                <form action={setAutoSubmitAction} className="space-y-2 text-sm">
                  <input type="hidden" name="appId" value={a.id} />
                  <input type="hidden" name="authorize" value="yes" />
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="confirm" required className="mt-1" />
                    <span>אני מאשר/ת למערכת להגיש בקשה זו בשמי ברגע שהיא מלאה ומאומתת במלואה.</span>
                  </label>
                  <SubmitButton variant="outline">מתן אישור להגשה אוטומטית</SubmitButton>
                </form>
              )}
              {a.autoSubmitAuthorized && !autoCheck.ok && <p className="mt-2 text-xs text-slate-500">ההגשה האוטומטית תתבצע כשיושלמו: {autoCheck.reasons.slice(0, 3).join(" ")}</p>}
            </Card>
          )}

          {open && s.automationSupport !== "auto" && (
            <Card id="manual">
              <CardTitle>הגשה ידנית מודרכת</CardTitle>
              <p className="mb-3 text-sm text-slate-600">{s.automationNote ?? "אתר המלגה אינו תומך בהגשה אוטומטית, או שטרם נותח."} כל הנתונים מוכנים עבורך:</p>
              <ol className="list-inside list-decimal space-y-2 text-sm">
                <li>
                  פתחו את{" "}
                  <a href={s.applicationUrl ?? s.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                    דף ההגשה הרשמי ↗
                  </a>{" "}
                  והתחברו אם נדרש.
                </li>
                <li>העתיקו את הערכים מרשימת &quot;שדות הבקשה&quot; לשדות המתאימים בטופס.</li>
                <li>
                  צרפו את המסמכים:{" "}
                  {fields
                    .filter((f) => f.type === "file")
                    .map((f) => {
                      const d = a.answers[f.key]?.documentId;
                      return d ? (
                        <a key={f.key} href={`/api/documents/${d}`} className="mx-1 text-brand-700 underline">
                          {DOCUMENT_TYPES[f.documentType ?? "other"]}
                        </a>
                      ) : (
                        <span key={f.key} className="mx-1 text-red-600">
                          {DOCUMENT_TYPES[f.documentType ?? "other"]} (חסר)
                        </span>
                      );
                    })}
                </li>
                <li>הדביקו את התשובות לשאלות הפתוחות שאישרתם.</li>
                <li>השלימו בעצמכם CAPTCHA או חתימה אם נדרשים, ושלחו.</li>
                <li>סמנו כאן שהבקשה הוגשה:</li>
              </ol>
              <form action={markManualAction} className="mt-3 space-y-2">
                <input type="hidden" name="appId" value={a.id} />
                <Label htmlFor="reference">מספר אסמכתא (אם התקבל)</Label>
                <Input id="reference" name="reference" />
                <SubmitButton variant="outline" confirm="לסמן שהבקשה הוגשה ידנית באתר המלגה?">
                  הגשתי את הבקשה ידנית
                </SubmitButton>
              </form>
            </Card>
          )}

          {open && (
            <Card>
              <CardTitle>המלגה לא מתאימה לי</CardTitle>
              <form action={withdrawApplicationAction} className="space-y-2">
                <input type="hidden" name="appId" value={a.id} />
                <p className="text-sm text-slate-600">הבקשה תוסר מרשימות המשימות, וכל אישור להגשה אוטומטית יבוטל. שום דבר לא יישלח.</p>
                <SubmitButton variant="outline" confirm="לסמן את הבקשה כלא רלוונטית?">
                  סימון כלא רלוונטית
                </SubmitButton>
              </form>
            </Card>
          )}

          {!open && a.status !== "expired" && a.status !== "withdrawn" && (
            <Card>
              <CardTitle>עדכון תוצאה</CardTitle>
              <form action={setOutcomeAction} className="space-y-2">
                <input type="hidden" name="appId" value={a.id} />
                <Select name="status" defaultValue={a.status === "submitted" ? "under_review" : a.status}>
                  <option value="under_review">בבדיקה</option>
                  <option value="accepted">התקבלה</option>
                  <option value="rejected">נדחתה</option>
                </Select>
                <SubmitButton variant="outline">עדכון</SubmitButton>
              </form>
            </Card>
          )}

          <Card>
            <CardTitle>היסטוריית פעולות</CardTitle>
            <ol className="relative space-y-3 border-r border-slate-200 pr-4 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="absolute -right-1.5 mt-1.5 h-3 w-3 rounded-full bg-brand-500" />
                  <p className="text-xs text-slate-500">
                    {formatDateTime(e.createdAt)} · {ACTOR[e.actor] ?? e.actor}
                  </p>
                  <p>{e.message}</p>
                </li>
              ))}
            </ol>
          </Card>
          <LinkButton href="/applications" variant="ghost">
            חזרה לכל הבקשות →
          </LinkButton>
        </div>
      </div>
    </>
  );
}
