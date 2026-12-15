import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, closeDb } from "../src/lib/db";

async function main() {
  await db.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("✔ המיגרציות הוחלו בהצלחה");
  await closeDb();
}

main().catch((e) => {
  console.error("✘ שגיאה בהחלת המיגרציות:", e);
  process.exit(1);
});
