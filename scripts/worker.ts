// Background worker: daily discovery, deadline checks every 6 hours, nightly backup. Times are Israel time.
import "dotenv/config";
import cron from "node-cron";
import { runDiscovery } from "../src/lib/discovery/engine";
import { runDeadlineChecks } from "../src/lib/jobs";
import { backup } from "./backup";

const TZ = "Asia/Jerusalem";

function safe(name: string, fn: () => Promise<unknown>) {
  return async () => {
    const t = Date.now();
    try {
      const r = await fn();
      console.log(`[worker] ${name} הסתיים (${Math.round((Date.now() - t) / 1000)} שניות)`, JSON.stringify(r)?.slice(0, 300));
    } catch (e) {
      console.error(`[worker] ${name} נכשל:`, e);
    }
  };
}

const discovery = safe("סריקת מלגות", () => runDiscovery("scheduled").then((r) => ({ created: r.created, updated: r.updated })));
const deadlines = safe("בדיקת מועדים", runDeadlineChecks);
const nightly = safe("גיבוי", backup);

cron.schedule("17 3 * * *", discovery, { timezone: TZ });
cron.schedule("5 */6 * * *", deadlines, { timezone: TZ });
cron.schedule("40 2 * * *", nightly, { timezone: TZ });

console.log("[worker] תהליך הרקע פועל: סריקה יומית 03:17, בדיקת מועדים כל 6 שעות, גיבוי יומי 02:40 (שעון ישראל)");
if (process.argv.includes("--now")) {
  void deadlines().then(discovery);
}
