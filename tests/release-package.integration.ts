import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { access, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { Pool } from "pg";
import { chromium } from "playwright";
import { LocalServices, root } from "../scripts/local-services.js";

let bundle: string;
before(async () => {
  bundle = await mkdtemp(join(tmpdir(), "ministry-release-"));
  // macOS can clone the isolated tree copy-on-write and falls back to copying across volumes.
  const recursive = process.platform === "darwin" ? "-cR" : "-R";
  await promisify(execFile)("cp", [recursive, `${join(root, ".local/release-app")}/.`, bundle], {
    timeout: 60000,
  });
});
after(async () => {
  if (bundle) await rm(bundle, { recursive: true, force: true });
});

test("standalone package verifies hashes, migration inputs and internal dependency links", async () => {
  const manifest = JSON.parse(await readFile(join(bundle, "release-manifest.json"), "utf8"));
  assert.equal(manifest.cloudVerified, false);
  assert.equal(manifest.node, "22.23.5");
  assert.equal(manifest.mode, "fixture");
  assert.match(manifest.revision, /^[a-f0-9]{40}$/);
  for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    assert.ok(Object.hasOwn(manifest.files, name), name);
    assert.deepEqual(await readFile(join(bundle, name)), await readFile(join(root, name)), name);
  }
  for (const file of Object.keys(manifest.files)) {
    if (!file.startsWith("dist/")) continue;
    const source = file.replace(/^dist\//, "src/").replace(/(\.d\.ts|\.js)$/, ".ts");
    await access(join(root, "packages/ministry", source));
  }
  for (const [path, checksum] of Object.entries(manifest.files)) {
    assert.equal(
      createHash("sha256")
        .update(await readFile(join(bundle, path)))
        .digest("hex"),
      checksum,
    );
  }
  assert.deepEqual(
    await readFile(join(bundle, "pnpm-lock.yaml")),
    await readFile(join(root, "pnpm-lock.yaml")),
  );
  assert.equal((await readdir(join(bundle, "migrations"))).length, 7);
  const rootPath = await realpath(bundle);
  for (const entry of await readdir(bundle, { recursive: true, withFileTypes: true })) {
    if (basename(entry.parentPath) === "node_modules")
      assert.notEqual(entry.name, "typescript", "compiler in runtime package");
    if (entry.isSymbolicLink()) {
      const path = join(entry.parentPath, entry.name);
      const resolved = await realpath(path);
      assert.ok(
        resolved === rootPath || resolved.startsWith(`${rootPath}/`),
        `External dependency: ${path}`,
      );
    }
  }
  const top = await readdir(bundle);
  assert.equal(
    top.some((name) => [".env", ".git", ".local", "tests", "scripts"].includes(name)),
    false,
  );
  const deps = await readdir(join(bundle, "node_modules"));
  for (const name of ["playwright", "inngest-cli", "tsx", "typescript", "@biomejs"])
    assert.equal(deps.includes(name), false);
});

test("isolated package serves its browser modules and database-backed session without source checkout", async () => {
  const services = new LocalServices();
  let lifecycle: import("../packages/ministry/src/runtime/lifecycle.js").Lifecycle | undefined;
  const browser = await chromium.launch();
  try {
    const { createServices }: typeof import("../packages/ministry/src/runtime/services.js") =
      await import(pathToFileURL(join(bundle, "dist/runtime/services.js")).href);
    const { createHttpApp }: typeof import("../packages/ministry/src/runtime/http-app.js") =
      await import(pathToFileURL(join(bundle, "dist/runtime/http-app.js")).href);
    const { Lifecycle }: typeof import("../packages/ministry/src/runtime/lifecycle.js") =
      await import(pathToFileURL(join(bundle, "dist/runtime/lifecycle.js")).href);
    const { createDeskClient }: typeof import("../packages/ministry/src/workflows/desk-client.js") =
      await import(pathToFileURL(join(bundle, "dist/workflows/desk-client.js")).href);
    const {
      deskMigrations,
      migrate,
      verifyMigrations,
    }: typeof import("../packages/ministry/src/adapters/postgres/migrate.js") = await import(
      pathToFileURL(join(bundle, "dist/adapters/postgres/migrate.js")).href
    );
    await services.start({ workflows: false, mode: "desk" });
    const pool = new Pool({ connectionString: services.databaseUrl });
    const runtime = createServices(pool, {
      schema: services.deskSchema,
      client: createDeskClient({ isDev: true, baseUrl: "http://127.0.0.1:1" }),
      accepting: () => false,
    });
    lifecycle = new Lifecycle(pool, runtime.jobs);
    const migrations = await deskMigrations(join(bundle, "migrations"));
    await migrate(pool, services.deskSchema, migrations);
    await verifyMigrations(pool, services.deskSchema, migrations);
    const server = createServer();
    lifecycle.server = server;
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://localhost:${address.port}`;
    server.on(
      "request",
      createHttpApp(runtime, {
        origin,
        execution: "local",
        localServe: false,
        revision: "package-test",
        workerReady: () => false,
        draining: () => false,
        accepting: () => false,
      }),
    );
    const context = await browser.newContext();
    const page = await context.newPage();
    const failures: string[] = [];
    page.on("pageerror", (e) => failures.push(e.message));
    page.on("response", (response) => {
      if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(origin);
    await page.waitForFunction(
      () => !(document.getElementById("request") as HTMLButtonElement).disabled,
    );
    assert.equal(await page.locator("#done").isChecked(), false);
    assert.equal(await page.locator("[data-mechanism]").count(), 12);
    assert.equal(await page.locator("[data-room]").count(), 6);
    assert.equal(
      await page
        .locator(".office-art")
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
      960,
    );
    assert.deepEqual(failures, []);
    await page.locator("#request").click();
    await page.waitForFunction(() =>
      document.getElementById("notice")?.textContent?.includes("temporarily closed"),
    );
    assert.equal(await page.evaluate(() => localStorage.getItem("ministry.pending")), null);
    assert.equal(await page.locator("#request").isEnabled(), true);
  } finally {
    await browser.close();
    try {
      await lifecycle?.stop();
    } finally {
      await services.close();
    }
  }
});

test("packaged production entrypoint rejects missing configuration without logging supplied secrets", async () => {
  await assert.rejects(
    promisify(execFile)(process.execPath, [join(bundle, "dist/server.js")], {
      cwd: bundle,
      timeout: 5000,
      env: { PATH: process.env.PATH, INNGEST_EVENT_KEY: "synthetic-secret-never-send" },
    }),
    (error: unknown) => {
      assert.ok(error && typeof error === "object" && "stderr" in error);
      assert.ok("code" in error);
      assert.equal(error.code, 1, "the entrypoint must reject configuration before the timeout");
      assert.match(String(error.stderr), /startup_failed/);
      assert.equal(JSON.parse(String(error.stderr)).phase, "configuration");
      assert.doesNotMatch(String(error.stderr), /synthetic-secret/);
      return true;
    },
  );
});

test("package preflight checks revision and closed intake offline without disclosing secrets", async () => {
  const path = join(bundle, "release-manifest.json");
  const original = await readFile(path, "utf8");
  const manifest = JSON.parse(original);
  const env = {
    PATH: process.env.PATH,
    MINISTRY_MODE: "cloud",
    MINISTRY_PUBLIC_ORIGIN: "https://desk.example",
    MINISTRY_DEPLOYMENT_ID: manifest.revision,
    MINISTRY_INSTANCE_ID: "worker-1",
    MINISTRY_DATABASE_URL: "postgresql://app:synthetic-secret@db.invalid/ministry",
    INNGEST_EVENT_KEY: "synthetic-secret-for-events",
    INNGEST_SIGNING_KEY: "synthetic-secret-for-signing",
  };
  const run = (override: NodeJS.ProcessEnv = {}) =>
    promisify(execFile)(process.execPath, ["dist/manage.js", "preflight"], {
      cwd: bundle,
      env: { ...env, ...override },
      timeout: 10000,
    });
  const rejected = async (override?: NodeJS.ProcessEnv) =>
    assert.rejects(
      run(override),
      (error: Error & { code: number; stderr: string; stdout: string }) => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, /"status":"failed"/);
        assert.doesNotMatch(error.stdout + error.stderr, /synthetic-secret/);
        return true;
      },
    );
  try {
    // Exercise both archive and dirty manifests in this test's isolated copy.
    await writeFile(path, JSON.stringify({ ...manifest, dirty: null }));
    const result = await run();
    assert.deepEqual(JSON.parse(result.stdout), {
      action: "preflight",
      revision: manifest.revision,
      intake: "closed",
      cloudVerified: false,
    });
    assert.doesNotMatch(result.stderr, /synthetic-secret/);
    await rejected({ MINISTRY_DEPLOYMENT_ID: "0".repeat(40) });
    await rejected({ MINISTRY_ACCEPT_INTAKE: "true" });
    await rejected({ MINISTRY_MIGRATION_DATABASE_URL: env.MINISTRY_DATABASE_URL });
    const host = "dpg-example.frankfurt-postgres.render.com";
    const render = {
      RENDER: "true",
      IS_PULL_REQUEST: "false",
      RENDER_INSTANCE_ID: "srv-example-1",
      MINISTRY_INSTANCE_ID: undefined,
      MINISTRY_RENDER_DATABASE_HOST: host,
      MINISTRY_DATABASE_URL: env.MINISTRY_DATABASE_URL.replace("db.invalid", host),
    };
    const main = { ...render, RENDER_GIT_BRANCH: "main", RENDER_GIT_COMMIT: manifest.revision };
    for (const deployment of [render, main])
      assert.deepEqual(JSON.parse((await run(deployment)).stdout), JSON.parse(result.stdout));
    for (const invalid of [
      { IS_PULL_REQUEST: "true" },
      { IS_PULL_REQUEST: undefined },
      { RENDER_INSTANCE_ID: undefined },
      { RENDER_GIT_BRANCH: "preview" },
      { RENDER_GIT_COMMIT: undefined },
      { RENDER_GIT_COMMIT: "0".repeat(40) },
      { INNGEST_ENV: "staging" },
      { RAILWAY_GIT_BRANCH: "main" },
      { MINISTRY_RENDER_DATABASE_HOST: undefined },
    ])
      await rejected({ ...main, ...invalid });
    await writeFile(path, JSON.stringify({ ...manifest, dirty: true }));
    await rejected(main);
    await rejected();
  } finally {
    await writeFile(path, original);
  }
});
