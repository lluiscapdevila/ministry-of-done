import type { connect } from "inngest/connect";
import { z } from "zod";
import { createDatabasePool } from "./adapters/postgres/connection.js";
import { deskMigrations, migrate } from "./adapters/postgres/migrate.js";
import { readLocalConfig } from "./config.js";
import { createHttpApp } from "./runtime/http-app.js";
import { bounded, Lifecycle, listen, onSignals } from "./runtime/lifecycle.js";
import { localMigrations } from "./runtime/paths.js";
import { createServices } from "./runtime/services.js";
import { metadataObserver } from "./testing/clerk-hooks.js";
import { createDeskClient } from "./workflows/desk-client.js";

const config = readLocalConfig(process.env);
if (!/^p2_[a-f0-9]{32}$/.test(config.MINISTRY_SCHEMA))
  throw new Error("P2 requires an isolated local desk schema");
const transport = z
  .enum(["serve", "connect"])
  .parse(process.env.MINISTRY_LOCAL_TRANSPORT ?? "serve");
const connector = transport === "connect" ? await import("inngest/connect") : undefined;
let worker: Awaited<ReturnType<typeof connect>> | undefined;
const workerReady = () => !connector || worker?.state === connector.ConnectionState.ACTIVE;
const origin = `http://localhost:${config.MINISTRY_PORT}`;
const pool = createDatabasePool({
  connectionString: config.MINISTRY_DATABASE_URL,
  max: 12,
  connectionTimeoutMillis: 3000,
});
await migrate(pool, config.MINISTRY_SCHEMA, await deskMigrations(localMigrations));
const client = createDeskClient({
  baseUrl: config.INNGEST_BASE_URL,
  isDev: true,
  observe: metadataObserver(process.env.MINISTRY_TEST_HOOK_DIR),
});
const services = createServices(pool, {
  schema: config.MINISTRY_SCHEMA,
  client,
  accepting: () => workerReady() && !lifecycle.draining,
  hookDirectory: process.env.MINISTRY_TEST_HOOK_DIR,
  workflowVersion: z.enum(["v1", "v2"]).parse(process.env.MINISTRY_WORKFLOW_VERSION ?? "v2"),
});
const lifecycle = new Lifecycle(pool, services.jobs);
const app = createHttpApp(services, {
  origin,
  execution: "local",
  revision: "local",
  workerReady,
  localServe: transport === "serve",
  draining: () => lifecycle.draining,
  accepting: () => workerReady() && !lifecycle.draining,
});
lifecycle.server = await listen(app, config.MINISTRY_PORT, "127.0.0.1");
onSignals(lifecycle);
if (connector) {
  worker = await bounded(
    connector.connect({
      apps: [{ client, functions: services.functions }],
      maxWorkerConcurrency: 20,
      handleShutdownSignals: [],
    }),
    30000,
  );
  lifecycle.worker = worker;
  if (lifecycle.draining) await worker.close();
}
if (!lifecycle.draining) for (const job of services.jobs) job.start();
console.log(`Ministry desk: ${origin}`);
