import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { schemaName } from "../packages/ministry/src/adapters/postgres/connection.js";
import { command, LocalServices } from "./local-services.js";

const services = new LocalServices();
const schema = `p1_${randomUUID().replaceAll("-", "")}`;
try {
  await services.start({ workflows: false });
  await command(
    process.execPath,
    ["--import", "tsx", "--test", "tests/postgres/commands.integration.ts"],
    {
      env: {
        ...process.env,
        MINISTRY_P1_DATABASE_URL: services.databaseUrl,
        MINISTRY_P1_SCHEMA: schema,
      },
      timeoutMs: 120000,
    },
  );
} finally {
  if (services.databaseUrl) {
    const cleanup = new Pool({
      connectionString: services.databaseUrl,
      connectionTimeoutMillis: 3000,
    });
    try {
      await cleanup.query(`DROP SCHEMA IF EXISTS ${schemaName(schema)} CASCADE`);
    } finally {
      await cleanup.end();
      await services.close();
    }
  } else await services.close();
}
