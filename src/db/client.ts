import { Pool, type PoolClient } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/skene_demo";

declare global {
  var __skenePool: Pool | undefined;
}

export const pool =
  globalThis.__skenePool ??
  new Pool({
    connectionString,
    max: process.env.VERCEL ? 5 : 15,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__skenePool = pool;
}

export const db = drizzle(pool, { schema });
export type DbClient = NodePgDatabase<typeof schema>;

/**
 * Executes a database callback inside a transaction scoped strictly to a single
 * theatre tenant using the NOBYPASSRLS role `skene_app` and `app.current_theatre_id`.
 * Even if an application query omits `WHERE theatre_id = ...`, PostgreSQL RLS blocks cross-tenant reads/writes.
 */
export async function withTenantDb<T>(
  theatreId: string,
  fn: (tx: DbClient, rawClient: PoolClient) => Promise<T>
): Promise<T> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(theatreId)) {
    throw new Error("Invalid theatreId UUID for tenant DB scope");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE skene_app");
    await client.query("SELECT set_config('app.current_theatre_id', $1, true)", [
      theatreId,
    ]);
    const txDb = drizzle(client, { schema });
    const result = await fn(txDb, client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function verifyTenantContext(tx: DbClient): Promise<string | null> {
  const res = await tx.execute(
    sql`SELECT current_setting('app.current_theatre_id', true) AS tid`
  );
  const row = res.rows[0] as { tid?: string } | undefined;
  return row?.tid ?? null;
}
