import { Badge } from "./ui";
import { APPLICATION_STATUS, PRIORITY, VOLUNTEER_CATEGORY } from "@/lib/i18n/he";
import type { ApplicationStatus } from "@/lib/types";

export function VolunteerBadge({ category }: { category: string }) {
  const tone = category === "none" ? "green" : category === "required" ? "purple" : "amber";
  return <Badge tone={tone}>{VOLUNTEER_CATEGORY[category as keyof typeof VOLUNTEER_CATEGORY] ?? category}</Badge>;
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <Badge tone="gray">טרם הוגשה בקשה</Badge>;
  const tone =
    status === "accepted" || status === "submitted"
      ? "green"
      : status === "rejected" || status === "expired" || status === "withdrawn"
        ? "red"
        : status === "missing_info"
          ? "amber"
          : status === "awaiting_approval" || status === "ready_for_review"
            ? "blue"
            : status === "under_review"
              ? "teal"
              : "gray";
  return <Badge tone={tone}>{APPLICATION_STATUS[status as ApplicationStatus] ?? status}</Badge>;
}

export function ScoreBadge({ score, blocking }: { score: number; blocking?: boolean }) {
  const tone = blocking ? "red" : score >= 75 ? "green" : score >= 50 ? "blue" : score >= 30 ? "amber" : "red";
  return (
    <Badge tone={tone} className="font-bold">
      התאמה {score}/100
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const tone = priority === "critical" ? "red" : priority === "important" ? "amber" : "gray";
  return <Badge tone={tone}>{PRIORITY[priority as keyof typeof PRIORITY] ?? priority}</Badge>;
}

export function SampleBadge() {
  return <Badge tone="amber">נתוני דוגמה — לא מלגה אמיתית</Badge>;
}
