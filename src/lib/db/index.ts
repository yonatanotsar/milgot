import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { env } from "../env";

type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __milgotPool?: Pool; __milgotDb?: DB };

function create(): DB {
  const pool = globalForDb.__milgotPool ?? new Pool({ connectionString: env.databaseUrl, max: 10 });
  globalForDb.__milgotPool = pool;
  return drizzle(pool, { schema });
}

export const db: DB = globalForDb.__milgotDb ?? create();
if (process.env.NODE_ENV !== "production") globalForDb.__milgotDb = db;

export async function closeDb() {
  await globalForDb.__milgotPool?.end();
  globalForDb.__milgotPool = undefined;
  globalForDb.__milgotDb = undefined;
}

export { schema };
