import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function createDb(url: string) {
  const pool = new Pool({ connectionString: url, max: 10 });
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
  return cache.storefrontDb.db.transaction(fn);
}

export async function closeDb(): Promise<void> {
  await cache.storefrontDb?.pool.end();
  cache.storefrontDb = undefined;
}
