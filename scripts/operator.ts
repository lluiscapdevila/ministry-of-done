import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { Outbox } from "../packages/ministry/src/adapters/postgres/outbox.js";
import { loopbackUrl } from "../packages/ministry/src/config.js";
import { root } from "./local-services.js";

const [namespace, action = "status", id] = process.argv.slice(2);
if (!namespace || !/^p0_[a-f0-9]{32}$/.test(namespace) || !["status", "redrive"].includes(action))
  throw new Error("Usage: pnpm operator <local-run-namespace> status | redrive <message-uuid>");
const manifest: unknown = JSON.parse(
  await readFile(resolve(root, ".local", namespace, "runtime.json"), "utf8"),
);
if (
  !manifest ||
  typeof manifest !== "object" ||
  !("databaseUrl" in manifest) ||
  !("schema" in manifest) ||
  typeof manifest.databaseUrl !== "string" ||
  manifest.schema !== namespace.replace("p0_", "p2_")
)
  throw new Error("Invalid owned local runtime manifest");
if (!["postgres:", "postgresql:"].includes(loopbackUrl(manifest.databaseUrl).protocol))
  throw new Error("Expected a local Postgres database");
const pool = new Pool({ connectionString: manifest.databaseUrl, connectionTimeoutMillis: 3000 });
try {
  const outbox = new Outbox(pool, manifest.schema);
  if (action === "redrive") {
    if (!id) throw new Error("Provide the original blocked message UUID");
    if (!(await outbox.redrive(id))) throw new Error("Message is not blocked; no change made");
    console.log(JSON.stringify({ redriven: id }));
  }
  console.log(
    JSON.stringify({
      health: await outbox.health(),
      blocked: (
        await pool.query(
          `SELECT id,topic,attempts,last_error FROM "${manifest.schema}".outbox WHERE status='blocked' ORDER BY created_at LIMIT 100`,
        )
      ).rows,
    }),
  );
} finally {
  await pool.end();
}
