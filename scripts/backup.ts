// Database backup with pg_dump (custom format), keeping the newest BACKUP_KEEP files.
import "dotenv/config";
import { execFile } from "node:child_process";
import { mkdir, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function backup() {
  const dir = path.resolve(process.env.BACKUP_DIR ?? "./backups");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(dir, `milgot-${stamp}.dump`);
  await run("pg_dump", ["--format=custom", "--no-owner", "--file", file, process.env.DATABASE_URL ?? "postgres://milgot:milgot@localhost:5432/milgot"]);
  const keep = Number(process.env.BACKUP_KEEP ?? 14);
  const files = (await readdir(dir)).filter((f) => f.startsWith("milgot-") && f.endsWith(".dump")).sort();
  for (const old of files.slice(0, Math.max(0, files.length - keep))) await unlink(path.join(dir, old));
  return file;
}

if (process.argv[1]?.endsWith("backup.ts")) {
  backup()
    .then((f) => console.log(`✔ גיבוי נשמר: ${f}\n  (קבצי המסמכים נשמרים מוצפנים בתיקיית STORAGE_DIR — יש לגבות גם אותה)`))
    .catch((e) => {
      console.error("✘ הגיבוי נכשל:", e.message);
      process.exit(1);
    });
}
