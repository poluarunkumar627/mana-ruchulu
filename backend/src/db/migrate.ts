import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { PoolClient } from "pg";
import { loadConfig } from "../config.js";
import { createDatabase } from "./pool.js";

const config = loadConfig();
const database = createDatabase(config.databaseUrl);
const migrationsDirectory = resolve(process.cwd(), "../database/migrations");

async function applyMigration(client: PoolClient, name: string, sql: string): Promise<boolean> {
  await client.query("BEGIN");
  try {
    const existing = await client.query(
      "SELECT 1 FROM public.schema_migrations WHERE name = $1",
      [name],
    );
    if (existing.rowCount) {
      await client.query("COMMIT");
      return false;
    }
    await client.query(sql);
    await client.query(
      "INSERT INTO public.schema_migrations (name) VALUES ($1)",
      [name],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function migrate(): Promise<void> {
  const client = await database.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const names = (await readdir(migrationsDirectory))
      .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
      .sort();
    if (names.length === 0) throw new Error(`No SQL migrations found in ${migrationsDirectory}.`);

    for (const name of names) {
      const sql = await readFile(resolve(migrationsDirectory, name), "utf8");
      const applied = await applyMigration(client, name, sql);
      console.log(JSON.stringify({
        event: applied ? "migration_applied" : "migration_already_applied",
        migration: name,
      }));
    }
  } finally {
    client.release();
    await database.end();
  }
}

await migrate().catch((error: unknown) => {
  console.error(JSON.stringify({
    event: "database_migration_failed",
    message: error instanceof Error ? error.message : "Unknown migration error",
  }));
  process.exitCode = 1;
});
