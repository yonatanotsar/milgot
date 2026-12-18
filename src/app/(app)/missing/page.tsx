import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { applications, scholarships } from "@/lib/db/schema";
import { PRE_SUBMISSION, aggregateMissing } from "@/lib/applications/compute";
import { Badge, Card, Empty, LinkButton, PageHeader } from "@/components/ui";
import { getProfile, profileCompleteness } from "@/lib/profile";

const KIND = {
  document: { label: "מסמך להעלאה", tone: "red" as const },
  document_unverified: { label: "מסמך לאימות", tone: "amber" as const },
  profile_field: { label: "פרט בפרופיל", tone: "blue" as const },
  answer: { label: "תשובה בבקשה", tone: "purple" as const },
  draft_approval: { label: "טיוטה לאישור", tone: "teal" as const },
  eligibility_check: { label: "בדיקת תנאי זכאות", tone: "amber" as const },
};

export default async function MissingPage() {
  const user = await requireUser();
  const rows = await db
    .select({ a: applications, s: scholarships })
    .from(applications)
    .innerJoin(scholarships, eq(applications.scholarshipId, scholarships.id))
    .where(and(eq(applications.userId, user.id), inArray(applications.status, PRE_SUBMISSION)));
  const items = aggregateMissing(rows.map((r) => ({ id: r.a.id, scholarshipName: r.s.name, missing: r.a.missing })));
  const comp = profileCompleteness(await getProfile(user.id));
  return (
    <>
      <PageHeader
        title="מידע חסר"
        description="כל מה שחסר בכל הבקשות — במקום אחד. מסמך שנדרש בכמה מלגות מתבקש פעם אחת בלבד, וההעלאה מעדכנת את כל הבקשות."
      />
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
