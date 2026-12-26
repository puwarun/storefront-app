import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { DbError } from "@/lib/errors";
import * as schema from "./schema";

function createDb(url: string) {
  const pool = new Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10_000 });
  // An idle connection can drop when the database restarts. Without this the process would exit.
  pool.on("error", (error) => console.error("database connection lost:", error.message));
  return { pool, db: drizzle(pool, { schema }) };
}

type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db["db"]["transaction"]>[0]>[0];

// Kept on globalThis so Next.js hot reload does not open a new pool on every edit.
const cache = globalThis as typeof globalThis & { storefrontDb?: Db };

// Connects on first use, so `next build` does not need a database.
export async function withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!cache.storefrontDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    cache.storefrontDb = createDb(url);
  }
  try {
    return await cache.storefrontDb.db.transaction(fn);
  } catch (error) {
    throw withoutValues(error);
  }
}

/** Drizzle and pg put the row's values in their messages, and messages end up in logs. */
function withoutValues(error: unknown): unknown {
  const e = error as { cause?: unknown; query?: string } | null;
  const pg = (e?.cause ?? error) as { code?: unknown; constraint?: string } | null;
  if (e?.query === undefined && !(pg && "severity" in Object(pg))) return error;
  return new DbError(String(pg?.code ?? "unknown"), pg?.constraint, e?.query);
}

export async function closeDb(): Promise<void> {
  await cache.storefrontDb?.pool.end();
  cache.storefrontDb = undefined;
}
