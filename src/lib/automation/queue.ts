// Automation queue: in the free hosting setup the web server cannot run a browser, so work that needs one
// (form analysis, submission) and OCR is queued here and executed by the background runner (GitHub Actions).
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { automationJobs, type AutomationJob } from "../db/schema";
import { env } from "../env";

export type JobKind = AutomationJob["kind"];

export function queueMode() {
  return env.automationMode === "queue";
}

/** Queues a job (idempotent per kind + target) and asks the runner to start. Returns true if newly queued. */
export async function enqueue(kind: JobKind, targetId: string, userId: string | null, payload: Record<string, unknown> = {}) {
  const [row] = await db
    .insert(automationJobs)
    .values({ kind, targetId, userId, payload })
    .onConflictDoNothing()
    .returning({ id: automationJobs.id });
  if (row) await triggerRunner();
  return !!row;
}

export async function pendingJob(kind: JobKind, targetId: string) {
  return db.query.automationJobs.findFirst({
    where: and(eq(automationJobs.kind, kind), eq(automationJobs.targetId, targetId), inArray(automationJobs.status, ["queued", "running"])),
  });
}

export async function lastJob(kind: JobKind, targetId: string) {
  return db.query.automationJobs.findFirst({
    where: and(eq(automationJobs.kind, kind), eq(automationJobs.targetId, targetId)),
    orderBy: (j, { desc }) => [desc(j.createdAt)],
  });
}

/**
 * Starts the GitHub Actions runner right away (workflow_dispatch). Optional: without a token the scheduled
 * runs still pick the job up. Failures are logged, never shown as an error to the user.
 */
export async function triggerRunner() {
  const gh = env.githubDispatch;
  if (!gh) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${gh.repo}/actions/workflows/${gh.workflow}/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${gh.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: JSON.stringify({ ref: gh.ref, inputs: { task: "queue" } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[queue] runner dispatch failed", res.status, (await res.text()).slice(0, 200));
    return res.ok;
  } catch (e) {
    console.error("[queue] runner dispatch failed", e);
    return false;
  }
}

/** Atomically claims the next queued job (safe if two runners overlap). */
export async function claimNext(): Promise<AutomationJob | null> {
  // Jobs stuck in "running" for 30 minutes (runner killed) go back to the queue.
  await db
    .update(automationJobs)
    .set({ status: "queued" })
    .where(and(eq(automationJobs.status, "running"), lt(automationJobs.startedAt, new Date(Date.now() - 30 * 60_000))));
  const rows = await db.execute<AutomationJob>(sql`
    update ${automationJobs} set status = 'running', started_at = now(), attempts = attempts + 1
    where id = (
      select id from ${automationJobs} where status = 'queued'
      order by created_at for update skip locked limit 1
    )
    returning id`);
  const id = (rows.rows[0] as { id: string } | undefined)?.id;
  if (!id) return null;
  return (await db.query.automationJobs.findFirst({ where: eq(automationJobs.id, id) })) ?? null;
}

export async function finishJob(id: string, error?: string, retry = false) {
  await db
    .update(automationJobs)
    .set(error ? (retry ? { status: "queued", error } : { status: "failed", error, finishedAt: new Date() }) : { status: "done", error: null, finishedAt: new Date() })
    .where(eq(automationJobs.id, id));
}

export async function queuedCount() {
  const r = await db.select({ n: sql<number>`count(*)::int` }).from(automationJobs).where(eq(automationJobs.status, "queued"));
  return r[0]?.n ?? 0;
}

