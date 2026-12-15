import Link from "next/link";
import { Badge, Card } from "./ui";
import { SampleBadge, ScoreBadge, StatusBadge, VolunteerBadge } from "./badges";
import { deadlineLabel, formatAmountRange, formatDate, daysUntil } from "@/lib/format";
import type { ScholarshipView } from "@/lib/scholarships/views";
import { startApplicationAction } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export function ScholarshipCard({ v }: { v: ScholarshipView }) {
  const { s, eligibility, application } = v;
  const d = daysUntil(s.deadline);
  const urgent = d !== null && d >= 0 && d <= 7;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/scholarships/${s.id}`} dir="auto" className="user-content block text-right text-base font-semibold text-slate-900 hover:text-brand-700">
            {s.name}
          </Link>
          <p className="truncate text-sm text-slate-600">{s.organization ? <span dir="auto" className="user-content">{s.organization}</span> : "ארגון לא צוין"}</p>
        </div>
        <ScoreBadge score={eligibility.score} blocking={eligibility.hasBlockingUnmet} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <VolunteerBadge category={s.volunteerCategory} />
        <StatusBadge status={application?.status} />
        {s.isSample && <SampleBadge />}
        {!s.verified && !s.isSample && <Badge tone="gray">לא אומתה ידנית</Badge>}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-slate-500">סכום</dt>
        <dd className="font-medium">{formatAmountRange(s.amountMin, s.amountMax, s.currency, s.amountText)}</dd>
        <dt className="text-slate-500">מועד אחרון</dt>
        <dd className={urgent ? "font-semibold text-red-600" : ""}>
          {formatDate(s.deadline)} {s.deadline && <span className="text-xs text-slate-500">({deadlineLabel(s.deadline)})</span>}
        </dd>
        {s.volunteerCategory === "required" && (
          <>
            <dt className="text-slate-500">התנדבות</dt>
            <dd>
              {s.volunteerHours ? `${s.volunteerHours} שעות` : "היקף לא צוין"}
              {s.volunteerType && s.volunteerType.replace(/שעות התנדבות,?\s*/, "") ? ` · ${s.volunteerType.replace(/שעות התנדבות,?\s*/, "")}` : ""}
            </dd>
          </>
        )}
      </dl>
      {v.missingDocuments.length > 0 && (
        <p className="text-xs text-amber-700">מסמכים חסרים: {v.missingDocuments.join(", ")}</p>
      )}
      <div className="mt-auto flex gap-2 pt-1">
        {application ? (
          <Link href={`/applications/${application.id}`} className="inline-flex flex-1 items-center justify-center rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">
            לבקשה ({application.completion}%)
          </Link>
        ) : (
          <form action={startApplicationAction} className="flex-1">
            <input type="hidden" name="scholarshipId" value={s.id} />
            <SubmitButton className="w-full" pendingText="מכין בקשה…" disabled={s.status === "closed"}>
              הגשת בקשה
            </SubmitButton>
          </form>
        )}
        <Link href={`/scholarships/${s.id}`} className="inline-flex items-center justify-center rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">
          פרטים
        </Link>
      </div>
    </Card>
  );
}
