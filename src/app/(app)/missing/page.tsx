import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applications, scholarships } from "@/lib/db/schema";
import { PRE_SUBMISSION, aggregateMissing, effectiveFields } from "@/lib/applications/compute";
import { Badge, Card, CardTitle, Empty, Flash, LinkButton, PageHeader, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { approveDraftAction } from "@/app/actions";
import { getProfile, profileCompleteness } from "@/lib/profile";

const KIND = {
  document: { label: "מסמך להעלאה", tone: "red" as const },
  document_unverified: { label: "מסמך לאימות", tone: "amber" as const },
  profile_field: { label: "פרט בפרופיל", tone: "blue" as const },
  answer: { label: "תשובה בבקשה", tone: "purple" as const },
  draft_approval: { label: "טיוטה לאישור", tone: "teal" as const },
  eligibility_check: { label: "בדיקת תנאי זכאות", tone: "amber" as const },
};

export default async function MissingPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await db
    .select({ a: applications, s: scholarships })
    .from(applications)
    .innerJoin(scholarships, eq(applications.scholarshipId, scholarships.id))
    .where(and(eq(applications.userId, user.id), inArray(applications.status, PRE_SUBMISSION)));
  const items = aggregateMissing(rows.map((r) => ({ id: r.a.id, scholarshipName: r.s.name, missing: r.a.missing })));
  const comp = profileCompleteness(await getProfile(user.id));
  // Drafts written for open questions, to read, fix and approve here without opening each application.
  const drafts = rows.flatMap((r) =>
    effectiveFields(r.s as never)
      .filter((f) => r.a.answers[f.key]?.source === "draft" && !r.a.answers[f.key]?.approved)
      .map((f) => ({ appId: r.a.id, name: r.s.name, field: f, value: r.a.answers[f.key]!.value })),
  );
  return (
    <>
      <PageHeader
        title="מידע חסר"
        description="כל מה שחסר בכל הבקשות — במקום אחד. מסמך שנדרש בכמה מלגות מתבקש פעם אחת בלבד, וההעלאה מעדכנת את כל הבקשות."
      />
      <Flash ok={sp.ok} err={sp.err} />
      {drafts.length > 0 && (
        <Card id="drafts" className="mb-6">
          <CardTitle>טיוטות שממתינות לאישורך ({drafts.length})</CardTitle>
          <p className="mb-4 text-sm text-slate-600">
            המערכת כתבה טיוטה לכל שאלה פתוחה מתוך הפרופיל שלך. השלימו את החלקים שמסומנים [להשלמה], תקנו מה שצריך ואשרו. טיוטה לא נשלחת לפני שאישרת אותה.
          </p>
          <div className="space-y-5">
            {drafts.map((d) => (
              <form key={`${d.appId}:${d.field.key}`} action={approveDraftAction} className="space-y-2 border-t border-slate-100 pt-4 first:border-0 first:pt-0">
                <input type="hidden" name="appId" value={d.appId} />
                <input type="hidden" name="fieldKey" value={d.field.key} />
                <input type="hidden" name="back" value="/missing#drafts" />
                <p className="text-sm">
                  <Link href={`/applications/${d.appId}`} className="font-semibold underline">
                    {d.name}
                  </Link>
                  <span className="text-slate-600"> · {d.field.question ?? d.field.labelHe}</span>
                </p>
                <Textarea name="value" defaultValue={d.value} rows={6} aria-label={d.field.labelHe} />
                <SubmitButton variant="outline">אישור הטיוטה</SubmitButton>
              </form>
            ))}
          </div>
        </Card>
      )}
      {items.length === 0 ? (
        <Empty title="אין מידע חסר בבקשות הפתוחות 🎉">
          {comp.percent < 100 && (
            <>
              הפרופיל מלא ב-{comp.percent}%.{" "}
              <Link href="/profile" className="text-brand-700 underline">
                השלמת הפרופיל
              </Link>{" "}
              תשפר את ההתאמה למלגות.
            </>
          )}
        </Empty>
      ) : (
        <div className="space-y-3">
          {items.map((it) => {
            const k = KIND[it.kind];
            const firstApp = it.applications[0].id;
            const href =
              it.kind === "document"
                ? `/documents?type=${it.key.split(":")[1]}#upload`
                : it.kind === "document_unverified"
                  ? "/documents"
                  : it.kind === "profile_field"
                    ? "/profile"
                    : `/applications/${firstApp}`;
            return (
              <Card key={it.key} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={k.tone}>{k.label}</Badge>
                      <span className="font-semibold">{it.labelHe}</span>
                      {it.applications.length > 1 && <Badge tone="gray">נדרש ב-{it.applications.length} בקשות</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      עבור:{" "}
                      {it.applications.map((a, i) => (
                        <span key={a.id}>
                          {i > 0 && ", "}
                          <Link href={`/applications/${a.id}`} className="underline">
                            {a.name}
                          </Link>
                        </span>
                      ))}
                    </p>
                  </div>
                  <LinkButton href={href} variant={it.kind === "document" ? "primary" : "outline"}>
                    {it.kind === "document" ? "העלאה" : it.kind === "profile_field" ? "השלמה בפרופיל" : it.kind === "document_unverified" ? "לאימות" : "מעבר לבקשה"}
                  </LinkButton>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
