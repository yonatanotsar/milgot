// Background runner for the free hosting setup (runs in GitHub Actions; also works on any machine).
//   npx tsx scripts/automation.ts              queue + deadline checks + daily discovery if due
//   npx tsx scripts/automation.ts --discovery  also scan the scholarship sources now, even if a scan ran today
//   npx tsx scripts/automation.ts --studies    also check the paid-study sources now
//   npx tsx scripts/automation.ts --queue      only the automation queue (analysis, submission, OCR)
// The runner executes browser automation and OCR that the web server queued. Every submission is
// re-validated here against the same gate (complete, verified, explicitly approved) before it is sent.
import "dotenv/config";
import { execSync } from "node:child_process";
import { desc, eq, sql } from "drizzle-orm";
import { db, closeDb } from "../src/lib/db";
import { discoveryRuns, paidStudies } from "../src/lib/db/schema";
import { claimNext, finishJob } from "../src/lib/automation/queue";
import { AppError, executeSubmission } from "../src/lib/applications/service";
import { analyzeScholarshipForm } from "../src/lib/scholarships/service";
import { ocrStoredDocument } from "../src/lib/documents";
import { runDeadlineChecks } from "../src/lib/jobs";
import { runDiscovery } from "../src/lib/discovery/engine";
import { autoOpenForAllUsers, submitReadyForStandingUsers } from "../src/lib/applications/auto-open";
import { discoverPaidStudies } from "../src/lib/paid-studies/discover";
import type { AutomationJob } from "../src/lib/db/schema";

// Execute inline here, never re-queue (env.automationMode is read at call time).
process.env.MILGOT_RUNNER = "1";

const MAX_ATTEMPTS = 3;
const ready = { browser: false, ocr: false };

function sh(cmd: string) {
  console.log(`$ ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

/** Installs Chromium / Tesseract only when a job needs them, so idle runs stay short (free minutes). */
async function ensure(kind: AutomationJob["kind"]) {
  if ((kind === "analyze_form" || kind === "submit") && !ready.browser) {
    try {
      const { chromium } = await import("playwright");
      await (await chromium.launch()).close();
    } catch {
      sh("npx playwright install --with-deps chromium");
    }
    ready.browser = true;
  }
  if ((kind === "ocr" || kind === "submit") && !ready.ocr) {
    let hasHebrew = false;
    try {
      hasHebrew = execSync("tesseract --list-langs", { stdio: "pipe" }).toString().includes("heb");
    } catch {}
    if (!hasHebrew) {
      try {
        sh("sudo apt-get update -qq && sudo apt-get install -y -qq tesseract-ocr tesseract-ocr-heb tesseract-ocr-eng");
      } catch {
        console.warn("[runner] Tesseract לא הותקן — זיהוי טקסט בתמונות לא יהיה זמין");
      }
    }
    ready.ocr = true;
  }
}

async function runJob(job: AutomationJob) {
  await ensure(job.kind);
  if (job.kind === "submit") {
    const p = job.payload as { approval?: "user_click" | "auto"; answersHash?: string };
    await executeSubmission(job.userId!, job.targetId, p.approval ?? "auto", p.answersHash);
  } else if (job.kind === "analyze_form") {
    await analyzeScholarshipForm(job.targetId, job.userId ?? undefined);
  } else if (job.kind === "ocr") {
    await ocrStoredDocument(job.targetId);
  }
}

async function drainQueue() {
  let done = 0;
  for (let job = await claimNext(); job; job = await claimNext()) {
    const t = Date.now();
    try {
      await runJob(job);
      await finishJob(job.id);
      console.log(`[runner] ✔ ${job.kind} ${job.targetId} (${Math.round((Date.now() - t) / 1000)} שניות)`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // A refused submission (gate failed, site error) is final and already reported to the user.
      const retry = !(e instanceof AppError) && job.attempts < MAX_ATTEMPTS;
      await finishJob(job.id, msg.slice(0, 500), retry);
      console.error(`[runner] ✘ ${job.kind} ${job.targetId}: ${msg}${retry ? " (ינוסה שוב)" : ""}`);
    }
    done++;
  }
  return done;
}

async function discoveryDue() {
  const last = await db.query.discoveryRuns.findFirst({ where: eq(discoveryRuns.trigger, "scheduled"), orderBy: [desc(discoveryRuns.startedAt)] });
  return !last || Date.now() - last.startedAt.getTime() > 20 * 3600_000;
}

/** Paid studies are checked once a day, like the scholarship scan. */
async function studiesDue() {
  const [row] = await db.select({ at: sql<Date | null>`max(${paidStudies.checkedAt})` }).from(paidStudies);
  return !row?.at || Date.now() - new Date(row.at).getTime() > 20 * 3600_000;
}

async function main() {
  const onlyQueue = process.argv.includes("--queue");
  const n = await drainQueue();
  console.log(`[runner] טופלו ${n} משימות בתור`);
  if (!onlyQueue) {
    console.log("[runner] בדיקת מועדים:", JSON.stringify(await runDeadlineChecks()));
    if (process.argv.includes("--discovery") || (await discoveryDue())) {
      const r = await runDiscovery("scheduled");
      console.log(`[runner] סריקה: ${r.created} חדשות, ${r.updated} עודכנו`);
    }
    if (process.argv.includes("--studies") || process.argv.includes("--discovery") || (await studiesDue())) {
      const s = await discoverPaidStudies().catch((e) => ({ checked: 0, shown: 0, newlyShown: [], errors: [String(e)] }));
      console.log(`[runner] ניסויים בתשלום: נבדקו ${s.checked}, מוצגים ${s.shown}, חדשים ${s.newlyShown.length}${s.errors.length ? `, שגיאות: ${s.errors.join("; ")}` : ""}`);
    }
    // New matches get an application of their own (for users who turned this on).
    console.log(`[runner] נפתחו אוטומטית ${await autoOpenForAllUsers()} בקשות`);
    // Ready applications of users who authorised submission in advance.
    console.log(`[runner] הוגשו לפי האישור הכללי ${await submitReadyForStandingUsers(() => ensure("submit"))} בקשות`);
    // Jobs queued while the scheduled work ran.
    await drainQueue();
  }
  await closeDb();
}

main().catch(async (e) => {
  console.error("[runner] שגיאה:", e);
  await closeDb().catch(() => undefined);
  process.exit(1);
});
