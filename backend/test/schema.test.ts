import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

const migrationPath = resolve(process.cwd(), "../database/migrations/001_initial_schema.sql");
const migration = await readFile(migrationPath, "utf8");
const requestedTables = [
  "users",
  "customers",
  "admin_users",
  "categories",
  "products",
  "product_variants",
  "orders",
  "order_items",
  "addresses",
  "payments",
  "delivery_zones",
  "coupons",
  "order_status_history",
  "business_settings",
];
const rlsStart = migration.lastIndexOf("DO $$", migration.indexOf("ALTER TABLE public.%I ENABLE"));
const rlsEnd = migration.indexOf("END;\n$$;", rlsStart);
const rlsBlock = migration.slice(rlsStart, rlsEnd);

test("initial migration defines requested tables, paise amounts, and disabled launch defaults", () => {
  for (const table of requestedTables) {
    assert.match(migration, new RegExp(`CREATE TABLE public\\.${table}\\s*\\(`, "i"), `${table} table missing`);
  }
  assert.match(rlsBlock, /ALTER TABLE public\.%I ENABLE ROW LEVEL SECURITY/);
  for (const table of requestedTables) {
    assert.ok(rlsBlock.includes(`'${table}'`), `${table} is not included in the RLS table list`);
  }
  assert.match(migration, /price_paise integer NOT NULL CHECK \(price_paise >= 0\)/);
  assert.match(migration, /\('orders_enabled', 'false'::jsonb\)/);
  assert.match(migration, /\('cod_enabled', 'false'::jsonb\)/);
  assert.match(migration, /\('razorpay_enabled', 'false'::jsonb\)/);
  assert.doesNotMatch(migration, /INSERT INTO public\.orders/i);
});
