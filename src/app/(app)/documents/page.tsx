import { DateInput } from "@/components/date-input";
import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { Badge, Card, CardTitle, Empty, Flash, Input, Label, PageHeader, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FileInput } from "@/components/file-input";
import { deleteDocumentAction, uploadDocumentAction, verifyDocumentAction } from "@/app/actions";
import { DOCUMENT_STATUS, DOCUMENT_TYPES } from "@/lib/i18n/he";
import { formatDate, formatDateTime } from "@/lib/format";
import { documentText } from "@/lib/documents";
import type { DocumentStatus } from "@/lib/types";

function size(n: number) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; type?: string; back?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const docs = await db.select().from(documents).where(eq(documents.userId, user.id)).orderBy(desc(documents.createdAt));
  const back = sp.back && sp.back.startsWith("/") ? sp.back : "/documents";
  return (
    <>
      <PageHeader
        title="מסמכים"
        description="המסמכים נשמרים מוצפנים. מסמך משמש בבקשות רק לאחר שאישרת שהוא נכון — המערכת אינה מניחה שמסמך מכיל מידע שלא נבדק."
      />
      <Flash ok={sp.ok} err={sp.err} />
      <Card className="mb-6" id="upload">
        <CardTitle>העלאת מסמך</CardTitle>
        <form action={uploadDocumentAction} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <input type="hidden" name="back" value={back} />
          <div>
            <Label htmlFor="type">סוג המסמך</Label>
            <Select id="type" name="type" defaultValue={sp.type ?? "transcript"} required>
              {Object.entries(DOCUMENT_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="file">קובץ (PDF, תמונה, Word או טקסט, עד 15MB)</Label>
            <FileInput id="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" />
          </div>
          <SubmitButton pendingText="מעלה…">העלאה</SubmitButton>
          <div className="sm:col-span-4">
            <Label htmlFor="notes">הערה (רשות)</Label>
            <Input id="notes" name="notes" placeholder="למשל: גיליון ציונים לסמסטר א׳" />
          </div>
        </form>
        {back !== "/documents" && <p className="mt-2 text-xs text-slate-500">לאחר ההעלאה תוחזרו לבקשה.</p>}
      </Card>
      {docs.length === 0 ? (
        <Empty title="טרם הועלו מסמכים">מומלץ להתחיל באישור לימודים, גיליון ציונים, צילום תעודת זהות ואישור ניהול חשבון.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {docs.map((d) => {
            const text = documentText(d);
            return (
              <Card key={d.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{DOCUMENT_TYPES[d.type] ?? d.type}</p>
                    <a href={`/api/documents/${d.id}`} target="_blank" dir="auto" className="user-content block truncate text-sm text-brand-700 underline">
                      {d.fileName}
                    </a>
                    <p className="text-xs text-slate-500">
                      {size(d.size)} · הועלה {formatDateTime(d.createdAt)}
                      {d.validUntil && ` · בתוקף עד ${formatDate(d.validUntil)}`}
                    </p>
                    {d.notes && <p dir="auto" className="user-content text-xs text-slate-600">{d.notes}</p>}
                  </div>
                  <Badge tone={d.status === "verified" ? "green" : d.status === "rejected" ? "red" : "amber"}>{DOCUMENT_STATUS[d.status as DocumentStatus]}</Badge>
                </div>
                {text ? (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-slate-600">טקסט שחולץ ({d.extractionMethod === "ocr" ? "זיהוי תווים" : d.extractionMethod === "pdf" ? "PDF" : "קובץ טקסט"}) — לעיון בלבד, לא מאומת</summary>
                    <p dir="auto" className="user-content mt-1 max-h-40 overflow-y-auto whitespace-pre-line rounded bg-slate-50 p-2">{text.slice(0, 3000)}</p>
                  </details>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    {d.extractionMethod === "ocr-pending"
                      ? "זיהוי התווים (OCR) בתור ויסתיים בדקות הקרובות."
                      : d.extractionMethod === "ocr-unavailable"
                      ? "זיהוי תווים (OCR) אינו מותקן בשרת — לא חולץ טקסט."
                      : d.extractionMethod?.startsWith("pdf-scanned")
                        ? "קובץ PDF סרוק ללא שכבת טקסט."
                        : "לא חולץ טקסט מהקובץ."}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                  {d.status !== "verified" && (
                    <form action={verifyDocumentAction} className="flex flex-wrap items-end gap-2 text-xs">
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="decision" value="verify" />
                      <input type="hidden" name="back" value={back} />
                      <div>
                        <Label htmlFor={`v-${d.id}`} className="text-xs">
                          בתוקף עד (רשות)
                        </Label>
                        <div className="w-36"><DateInput id={`v-${d.id}`} name="validUntil" /></div>
                      </div>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" name="confirm" required /> בדקתי שהמסמך נכון, עדכני ושייך לי
                      </label>
                      <SubmitButton variant="success" className="px-3 py-1 text-xs">
                        אימות
                      </SubmitButton>
                    </form>
                  )}
                  {d.status !== "rejected" && (
                    <form action={verifyDocumentAction}>
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <input type="hidden" name="back" value={back} />
                      <SubmitButton variant="ghost" className="px-3 py-1 text-xs">
                        סימון כלא תקין
                      </SubmitButton>
                    </form>
                  )}
                  <form action={deleteDocumentAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton variant="ghost" className="px-3 py-1 text-xs text-red-600" confirm="למחוק את המסמך לצמיתות?">
                      מחיקה
                    </SubmitButton>
                  </form>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
