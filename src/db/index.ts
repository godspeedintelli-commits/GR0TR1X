import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { createMockDb } from "./mock";

const databaseUrl = process.env.DATABASE_URL;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaMockWarned?: boolean;
};

let pool: Pool = undefined as unknown as Pool;
let dbInstance: ReturnType<typeof drizzle>;

if (databaseUrl) {
  try {
    pool =
      globalForDb.__arenaNextJsPostgresqlPool ??
      new Pool({ connectionString: databaseUrl });

    if (process.env.NODE_ENV !== "production") {
      globalForDb.__arenaNextJsPostgresqlPool = pool;
    }

    dbInstance = drizzle(pool);
  } catch (err) {
    console.warn("[AI Studio] Failed to initialize PostgreSQL — using in-memory mock", err);
    dbInstance = createMockDb() as unknown as ReturnType<typeof drizzle>;
  }
} else {
  if (!globalForDb.__arenaMockWarned && process.env.NEXT_PHASE !== "phase-production-build") {
    globalForDb.__arenaMockWarned = true;
    console.warn("[AI Studio] DATABASE_URL not set — using in-memory Drizzle mock");
  }
  dbInstance = createMockDb() as unknown as ReturnType<typeof drizzle>;
}

export { pool };
export const db = dbInstance;
