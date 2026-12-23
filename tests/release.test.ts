import assert from "node:assert/strict";
import { test } from "node:test";
import { bounded, Lifecycle, watchWorker } from "../packages/ministry/src/runtime/lifecycle.js";
import {
  readCloudConfig,
  readDatabaseConfig,
} from "../packages/ministry/src/runtime/release-config.js";

const environment = {
  MINISTRY_MODE: "cloud",
  MINISTRY_PUBLIC_ORIGIN: "https://ministry.example",
  MINISTRY_DEPLOYMENT_ID: "a".repeat(40),
  MINISTRY_INSTANCE_ID: "worker-1",
  MINISTRY_DATABASE_URL: "postgresql://app:synthetic@db.example/ministry",
  INNGEST_EVENT_KEY: "synthetic-event-key-for-tests",
  INNGEST_SIGNING_KEY: "synthetic-signing-key-for-tests",
};
test("release config requires explicit Cloud mode, verified TLS and closed initial intake", () => {
  const config = readCloudConfig(environment);
  assert.equal(config.MINISTRY_ACCEPT_INTAKE, "false");
  assert.equal(config.database.ssl.rejectUnauthorized, true);
  assert.equal(config.schema, "ministry");
  assert.equal(config.MINISTRY_PORT, 8080);
  assert.throws(() => readCloudConfig({ ...environment, MINISTRY_MODE: undefined }));
  assert.throws(() => readCloudConfig({ ...environment, INNGEST_SIGNING_KEY: undefined }));
});
test("release config rejects credential redirection, test hooks and implicit branch selection", () => {
  for (const key of [
    "INNGEST_DEV",
    "INNGEST_BASE_URL",
    "INNGEST_API_BASE_URL",
    "INNGEST_CONNECT_GATEWAY_URL",
    "INNGEST_ENV",
    "MINISTRY_MIGRATION_DATABASE_URL",
    "MINISTRY_TEST_DATABASE_URL",
    "MINISTRY_TEST_WORKERS",
    "MINISTRY_TEST_HOOK_DIR",
    "MINISTRY_SCHEMA",
    "MINISTRY_WORKFLOW_VERSION",
    "MINISTRY_LOCAL_TRANSPORT",
    "RENDER_GIT_BRANCH",
  ])
    assert.throws(() => readCloudConfig({ ...environment, [key]: "untrusted" }), key);
  for (const origin of [
    "http://ministry.example",
    "https://ministry.example/",
    "https://ministry.example/path",
    "https://user@ministry.example",
    "https://localhost",
  ])
    assert.throws(() => readCloudConfig({ ...environment, MINISTRY_PUBLIC_ORIGIN: origin }));
});
test("release configuration rejects template credentials", () => {
  for (const key of [
    "INNGEST_EVENT_KEY",
    "INNGEST_SIGNING_KEY",
    "INNGEST_SIGNING_KEY_FALLBACK",
    "MINISTRY_INSTANCE_ID",
  ])
    assert.throws(() =>
      readCloudConfig({ ...environment, [key]: "REPLACE_FROM_INNGEST_SECRET_STORE" }),
    );
  assert.throws(() =>
    readCloudConfig({
      ...environment,
      MINISTRY_DATABASE_URL: "postgresql://app:REPLACE_SECRET@db.example/ministry",
    }),
  );
});
test("database config rejects SSL query overrides and separates migration credentials", () => {
  for (const suffix of [
    "?sslmode=no-verify",
    "?sslmode=disable",
    "?sslrootcert=other",
    "#fragment",
  ])
    assert.throws(() =>
      readDatabaseConfig({
        ...environment,
        MINISTRY_DATABASE_URL: environment.MINISTRY_DATABASE_URL + suffix,
      }),
    );
  assert.throws(() => readDatabaseConfig({ ...environment, NODE_TLS_REJECT_UNAUTHORIZED: "0" }));
  assert.throws(() => readDatabaseConfig(environment, true));
  assert.equal(
    readDatabaseConfig(
      {
        ...environment,
        MINISTRY_MIGRATION_DATABASE_URL: "postgres://migrator:synthetic@db.example/ministry",
      },
      true,
    ).connectionString,
    "postgres://migrator:synthetic@db.example/ministry",
  );
});
test("Render requires the pinned external Postgres host and verified TLS for both roles", () => {
  const host = "dpg-example.frankfurt-postgres.render.com";
  for (const migration of [false, true]) {
    const key = migration ? "MINISTRY_MIGRATION_DATABASE_URL" : "MINISTRY_DATABASE_URL";
    const url = `postgresql://role:synthetic@${host}:5432/ministry`;
    const env = { RENDER: "true", MINISTRY_RENDER_DATABASE_HOST: host, [key]: url };
    const config = readDatabaseConfig(env, migration);
    assert.equal(config.connectionString, url);
    assert.deepEqual(config.ssl, { rejectUnauthorized: true });
    const rejected = (overrides: NodeJS.ProcessEnv) =>
      assert.throws(() => readDatabaseConfig({ ...env, ...overrides }, migration));
    rejected({ MINISTRY_RENDER_DATABASE_HOST: undefined });
    rejected({ IS_PULL_REQUEST: "true" });
    for (const invalid of ["dpg-example", "localhost", `${host}.invalid`, "127.0.0.1"])
      rejected({ MINISTRY_RENDER_DATABASE_HOST: invalid, [key]: url.replace(host, invalid) });
    rejected({ [key]: url.replace("dpg-example", "dpg-other") });
    rejected({ [key]: url.replace(":synthetic", "") });
    rejected({ [key]: `${url}?sslmode=require` });
    // A one-off migration outside Render must enforce the same host pin.
    rejected({ RENDER: undefined, [key]: url.replace(host, "dpg-example") });
  }
});

test("shutdown drains HTTP/jobs/worker before the pool and repeated signals share one close", async () => {
  let release = () => {},
    poolClosed = false,
    jobsStopped = false;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const lifecycle = new Lifecycle(
    {
      end: async () => {
        poolClosed = true;
      },
    },
    [
      {
        stop: async () => {
          jobsStopped = true;
        },
      },
    ],
  );
  lifecycle.worker = { close: () => pending };
  const first = lifecycle.stop();
  assert.equal(lifecycle.draining, true);
  assert.equal(first, lifecycle.stop());
  assert.equal(poolClosed, false);
  release();
  await first;
  assert.equal(jobsStopped, true);
  assert.equal(poolClosed, true);
});
test("failed drain still waits for other consumers before closing the pool", async () => {
  let release = () => {},
    poolClosed = false;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const lifecycle = new Lifecycle(
    {
      end: async () => {
        poolClosed = true;
      },
    },
    [{ stop: () => pending }],
  );
  lifecycle.worker = {
    close: async () => {
      throw new Error("synthetic");
    },
  };
  const stopped = lifecycle.stop();
  assert.equal(poolClosed, false);
  release();
  await assert.rejects(stopped, /runtime_shutdown_failed/);
  assert.equal(poolClosed, true);
});
test("startup and drain have a bounded deadline", async () => {
  await assert.rejects(bounded(new Promise(() => {}), 10), /runtime_deadline/);
});

test("terminal worker loss reports only safe fields and exits after draining, including failed drains", async (t) => {
  const events: unknown[] = [];
  t.mock.method(console, "error", (line: string) => events.push(JSON.parse(line)));
  const secret = new Error("sensitive worker detail");
  const exit = (code: number) => events.push(code);
  for (const failed of [false, true]) {
    const lifecycle = new Lifecycle(
      {
        end: async () => {
          events.push("pool");
          if (failed) throw secret;
        },
      },
      [],
    );
    await watchWorker(lifecycle, failed ? Promise.reject(secret) : Promise.resolve(), exit);
    assert.deepEqual(events.splice(0), [
      { component: "runtime", status: "worker_closed" },
      "pool",
      ...(failed ? [{ component: "runtime", status: "shutdown_incomplete" }] : []),
      1,
    ]);
    await watchWorker(lifecycle, Promise.resolve(), exit);
    assert.deepEqual(events, []);
  }
});
