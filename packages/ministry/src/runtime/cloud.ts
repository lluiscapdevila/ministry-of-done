import { fileURLToPath } from "node:url";
import { ConnectionState, connect } from "inngest/connect";
import { createDatabasePool } from "../adapters/postgres/connection.js";
import { deskMigrations, verifyMigrations } from "../adapters/postgres/migrate.js";
import { createDeskClient } from "../workflows/desk-client.js";
import { createHttpApp } from "./http-app.js";
import { bounded, drain, Lifecycle, listen, onSignals, watchWorker } from "./lifecycle.js";
import type { readCloudConfig } from "./release-config.js";
import { createServices } from "./services.js";
export type StartupPhase = "services" | "migrations" | "http" | "worker" | "jobs";
export async function startCloud(
  config: ReturnType<typeof readCloudConfig>,
  mark: (phase: StartupPhase) => void,
) {
  mark("services");
  const pool = createDatabasePool(config.database);
  const client = createDeskClient({
    isDev: false,
    eventKey: config.INNGEST_EVENT_KEY,
    signingKey: config.INNGEST_SIGNING_KEY,
    signingKeyFallback: config.INNGEST_SIGNING_KEY_FALLBACK,
    appVersion: config.MINISTRY_DEPLOYMENT_ID,
  });
  let connection: Awaited<ReturnType<typeof connect>> | undefined;
  const workerReady = () => connection?.state === ConnectionState.ACTIVE;
  const accepting = () =>
    config.MINISTRY_ACCEPT_INTAKE === "true" && workerReady() && !lifecycle.draining;
  const services = createServices(pool, { schema: config.schema, client, accepting });
  const lifecycle = new Lifecycle(pool, services.jobs);
  try {
    mark("migrations");
    await verifyMigrations(
      pool,
      config.schema,
      await deskMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))),
    );
    mark("http");
    const app = createHttpApp(services, {
      origin: config.MINISTRY_PUBLIC_ORIGIN,
      execution: "cloud",
      revision: config.MINISTRY_DEPLOYMENT_ID,
      workerReady,
      accepting,
      draining: () => lifecycle.draining,
    });
    lifecycle.server = await listen(app, config.MINISTRY_PORT, "0.0.0.0");
    onSignals(lifecycle);
    mark("worker");
    const pending = connect({
      apps: [{ client, functions: services.functions }],
      instanceId: config.MINISTRY_INSTANCE_ID,
      maxWorkerConcurrency: 20,
      handleShutdownSignals: [],
    });
    await bounded(
      pending.then(async (worker) => {
        if (lifecycle.draining) {
          await worker.close();
          throw new Error("startup_cancelled");
        }
        connection = worker;
        lifecycle.worker = worker;
        void watchWorker(lifecycle, worker.closed);
      }),
      30000,
    );
    mark("jobs");
    for (const job of services.jobs) job.start();
    console.log(
      JSON.stringify({
        component: "runtime",
        status: "connected",
        revision: config.MINISTRY_DEPLOYMENT_ID,
        mode: "fixture",
      }),
    );
    return lifecycle;
  } catch (error) {
    await drain(lifecycle);
    throw error;
  }
}
