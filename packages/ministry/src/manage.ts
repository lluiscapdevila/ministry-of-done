import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { deskMigrations, migrate, verifyMigrations } from "./adapters/postgres/migrate.js";
import { Outbox } from "./adapters/postgres/outbox.js";
import { preparePackagedConfig } from "./runtime/packaged-config.js";
import { readDatabaseConfig } from "./runtime/release-config.js";

async function main() {
  const [action, id] = process.argv.slice(2);
  if (action === "preflight") {
    const config = await preparePackagedConfig(process.env);
    if (config.MINISTRY_ACCEPT_INTAKE !== "false") throw new Error("close_intake_first");
    console.log(
      JSON.stringify({
        action,
        revision: config.MINISTRY_DEPLOYMENT_ID,
        intake: "closed",
        cloudVerified: false,
      }),
    );
    return;
  }
  if (!["migrate", "check", "status", "redrive"].includes(action ?? ""))
    throw new Error("invalid_action");
  const pool = new Pool(readDatabaseConfig(process.env, action === "migrate"));
  pool.on("error", () =>
    console.error(JSON.stringify({ component: "database", status: "unavailable" })),
  );
  try {
    const migrations = await deskMigrations(
      fileURLToPath(new URL("../migrations/", import.meta.url)),
    );
    if (action === "migrate") await migrate(pool, "ministry", migrations);
    await verifyMigrations(pool, "ministry", migrations);
    const outbox = new Outbox(pool, "ministry");
    if (action === "redrive") {
      if (!id || !(await outbox.redrive(id))) throw new Error("message_not_blocked");
      console.log(JSON.stringify({ redriven: id }));
    }
    const { rows } = await pool.query(
      'SELECT count(*)::int AS active FROM "ministry".applications WHERE terminal_at IS NULL',
    );
    console.log(
      JSON.stringify({
        action,
        migrations: migrations.map((m) => m.version),
        health: await outbox.health(),
        activeApplications: rows[0].active,
      }),
    );
  } finally {
    await pool.end();
  }
}
void main().catch(() => {
  console.error(
    JSON.stringify({
      component: "operator",
      status: "failed",
      hint: "Check action, runtime configuration, release revision and database permissions",
    }),
  );
  process.exitCode = 1;
});
