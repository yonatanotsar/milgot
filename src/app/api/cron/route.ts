// Scheduled jobs over HTTP (for hosts with HTTP cron, e.g. Vercel Cron). Protected by CRON_SECRET.
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { runAllJobs, runDeadlineChecks } from "@/lib/jobs";

export const maxDuration = 300;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = url.searchParams.get("secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!env.cronSecret || secret !== env.cronSecret) return NextResponse.json({ error: "אין הרשאה" }, { status: 401 });
  const job = url.searchParams.get("job") ?? "all";
  const result = job === "deadlines" ? await runDeadlineChecks() : await runAllJobs("scheduled");
  return NextResponse.json({ ok: true, result });
}
