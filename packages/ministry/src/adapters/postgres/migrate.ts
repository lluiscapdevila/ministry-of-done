import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import { inTransaction, schemaName } from "./connection.js";

export type Migration = { version: string; sql: string };
export async function deskMigrations(directory: string): Promise<Migration[]> {
  return [
    ...(await departmentMigrations(directory)),
    { version: "0004-clerks", sql: await readFile(join(directory, "0004-clerks.sql"), "utf8") },
    {
      version: "0005-dossier-indexes",
      sql: await readFile(join(directory, "0005-dossier-indexes.sql"), "utf8"),
    },
    {
      version: "0006-admission-indexes",
      sql: await readFile(join(directory, "0006-admission-indexes.sql"), "utf8"),
    },
    { version: "0007-journey", sql: await readFile(join(directory, "0007-journey.sql"), "utf8") },
  ];
}
export async function departmentMigrations(directory: string): Promise<Migration[]> {
  return [
    ...(await verticalSliceMigrations(directory)),
    {
      version: "0003-departments",
      sql: await readFile(join(directory, "0003-departments.sql"), "utf8"),
    },
  ];
}
export async function verticalSliceMigrations(directory: string): Promise<Migration[]> {
  return [
    await domainMigration(directory),
    {
      version: "0002-delivery-and-sessions",
      sql: await readFile(join(directory, "0002-delivery-and-sessions.sql"), "utf8"),
    },
  ];
}
export async function domainMigration(directory: string): Promise<Migration> {
  return {
    version: "0001-domain",
    sql: await readFile(join(directory, "0001-domain.sql"), "utf8"),
  };
}
export async function migrate(
  pool: Pool,
  schema: string,
  migrations: readonly Migration[],
): Promise<void> {
  await inTransaction(pool, schema, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1),1)", [schema]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schemaName(schema)}`);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
    for (const migration of migrations) {
      const checksum = createHash("sha256").update(migration.sql).digest("hex");
      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM schema_migrations WHERE version=$1",
        [migration.version],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== checksum)
          throw new Error(`Migration checksum mismatch: ${migration.version}`);
        continue;
      }
      await client.query(migration.sql);
      await client.query("INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)", [
        migration.version,
        checksum,
      ]);
    }
  });
}

// A runtime role only reads migration receipts. Applying DDL is a separate operator action.
export async function verifyMigrations(
  pool: Pool,
  schema: string,
  migrations: readonly Migration[],
): Promise<void> {
  await inTransaction(
    pool,
    schema,
    async (client) => {
      const rows = (
        await client.query<{ version: string; checksum: string }>(
          "SELECT version,checksum FROM schema_migrations",
        )
      ).rows;
      for (const migration of migrations) {
        const checksum = createHash("sha256").update(migration.sql).digest("hex");
        if (!rows.some((row) => row.version === migration.version && row.checksum === checksum))
          throw new Error(`Migration missing or changed: ${migration.version}`);
      }
    },
    "snapshot",
  );
}
