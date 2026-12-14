import "./load-env";
import fs from "node:fs";
import path from "node:path";
import { pool } from "./client";

async function main() {
  const sqlPath = path.resolve(process.cwd(), "src/db/rls.sql");
  const rlsSql = fs.readFileSync(sqlPath, "utf8");
  await pool.query(rlsSql);
  console.log("PostgreSQL Row-Level Security policies applied cleanly.");
  await pool.end();
}

main().catch((err) => {
  console.error("Failed to apply RLS:", err);
  process.exit(1);
});
