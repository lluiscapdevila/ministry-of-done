import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { loopbackUrl } from "../packages/ministry/src/config.js";
import { ProbeStore } from "../packages/ministry/src/testing/probe-store.js";
import { remainingInScenario, remainingUntil, scenarioDeadline } from "./deadline.js";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function command(
  program: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; quiet?: boolean; timeoutMs?: number } = {},
) {
  const child = spawn(program, args, {
    cwd: root,
    env: options.env ?? process.env,
    stdio: options.quiet ? "pipe" : "inherit",
  });
  let output = "";
  child.stdout?.on("data", (value: Buffer) => {
    output += value.toString();
  });
  child.stderr?.on("data", (value: Buffer) => {
    output += value.toString();
  });
  const timer = setTimeout(() => child.kill("SIGTERM"), options.timeoutMs ?? 60000);
  try {
    const [code] = await once(child, "close");
    if (code !== 0)
      throw new Error(`${program} exited ${code}${options.quiet ? `: ${output}` : ""}`);
    return output.trim();
  } finally {
    clearTimeout(timer);
  }
}

export async function waitFor<T>(
  description: string,
  predicate: () => Promise<T | undefined>,
  timeoutMs = 15000,
): Promise<T> {
  const deadline = Math.min(
    Date.now() + timeoutMs,
    scenarioDeadline.getStore() ?? Number.POSITIVE_INFINITY,
  );
  while (Date.now() < deadline) {
    const value = await predicate();
    remainingUntil(deadline);
    if (value !== undefined) return value;
    await delay(Math.min(100, remainingUntil(deadline)));
  }
  throw new Error(`Timed out: ${description}`);
}

async function unusedPort(): Promise<number> {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing allocated port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function stopChild(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const pid = child.pid;
  const exited = once(child, "exit");
  process.kill(-pid, "SIGTERM");
  const killed = setTimeout(() => {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      /* Already stopped. */
    }
  }, 5000);
  await exited;
  clearTimeout(killed);
}

export type Run = { id: string; status: string; function: { slug: string } };
export type RunTrace = {
  name: string;
  status: string;
  stepOp: string | null;
  childrenSpans: RunTrace[];
};

type StartOptions = {
  workflows?: boolean;
  mode?: "probe" | "desk";
  testHooks?: boolean;
  workflowVersion?: "v1" | "v2";
  transport?: "serve" | "connect";
};

export class LocalServices {
  constructor(private readonly temporaryRoot = tmpdir()) {}
  private readonly startedAt = new Date().toISOString();
  readonly namespace = `p0_${randomUUID().replaceAll("-", "")}`;
  readonly logDirectory = join(root, ".local", this.namespace);
  appUrl = "";
  inngestUrl = "";
  databaseUrl = "";
  readonly deskSchema = this.namespace.replace("p0_", "p2_");
  private appChild?: ChildProcess;
  private appEnvironment?: NodeJS.ProcessEnv;
  private appArgs: string[] = [];
  private deskMode = false;
  private deskDropped = false;
  store!: ProbeStore;
  private readonly children: ChildProcess[] = [];
  private pgDirectory?: string;
  private pgBin?: string;
  private cleanupPromise?: Promise<void>;
  private schemaDropped = false;
  private storeClosed = false;
  private interrupted = false;
  private finishStartup: () => void = () => {};
  private readonly startupFinished = new Promise<void>((resolve) => {
    this.finishStartup = resolve;
  });
  private readonly interrupt = () => {
    if (this.interrupted) return;
    this.interrupted = true;
    void this.startupFinished
      .then(() => this.close())
      .then(
        () => process.exit(130),
        (error: unknown) => {
          console.error(error);
          process.exit(1);
        },
      );
  };

  async start(options: StartOptions = {}) {
    process.on("SIGINT", this.interrupt);
    process.on("SIGTERM", this.interrupt);
    this.deskMode = options.mode === "desk";
    try {
      await mkdir(this.logDirectory, { recursive: true });
      await this.startDatabase();
      if (options.workflows !== false) await this.startWorkflows(options);
      return this;
    } catch (error) {
      await this.close();
      throw new Error(`P0 startup failed. Local logs: ${this.logDirectory}`, { cause: error });
    } finally {
      this.finishStartup();
    }
  }

  // Database ownership is established before spawning so failed startup can clean it up.
  private async startDatabase() {
    let databaseUrl = process.env.MINISTRY_TEST_DATABASE_URL;
    if (databaseUrl) {
      const url = loopbackUrl(databaseUrl);
      if (!["postgres:", "postgresql:"].includes(url.protocol))
        throw new Error("Invalid local test database URL");
    } else {
      this.pgBin =
        process.env.PG_BINDIR ?? (await command("pg_config", ["--bindir"], { quiet: true }));
      this.pgDirectory = await mkdtemp(join(this.temporaryRoot, "ministry-p0-"));
      const port = await unusedPort();
      await command(
        join(this.pgBin, "initdb"),
        [
          "-D",
          this.pgDirectory,
          "-U",
          "ministry_p0",
          "-A",
          "trust",
          "--no-locale",
          "--encoding=UTF8",
        ],
        { quiet: true },
      );
      await command(
        join(this.pgBin, "pg_ctl"),
        [
          "-D",
          this.pgDirectory,
          "-l",
          join(this.logDirectory, "postgres.log"),
          "-o",
          `-h 127.0.0.1 -p ${port} -k ${this.pgDirectory}`,
          "-w",
          "start",
        ],
        { quiet: true },
      );
      databaseUrl = `postgresql://ministry_p0@127.0.0.1:${port}/postgres`;
    }
    this.store = new ProbeStore(databaseUrl, this.namespace);
    await this.store.initialize();
    this.databaseUrl = databaseUrl;
  }

  // Keep the app's local environment and native transport registration in one place.
  private async startWorkflows(options: StartOptions) {
    const appPort = await unusedPort();
    const inngestPort = await unusedPort();
    this.appUrl = `http://${this.deskMode ? "localhost" : "127.0.0.1"}:${appPort}`;
    this.inngestUrl = `http://127.0.0.1:${inngestPort}`;
    const environment = { ...process.env };
    for (const key of Object.keys(environment))
      if (key.startsWith("INNGEST_") || key.startsWith("OTEL_")) delete environment[key];
    Object.assign(environment, {
      INNGEST_DEV: "1",
      MINISTRY_WORKFLOW_VERSION: options.workflowVersion ?? "v2",
      MINISTRY_LOCAL_TRANSPORT: options.transport ?? "serve",
      INNGEST_BASE_URL: this.inngestUrl,
      MINISTRY_DATABASE_URL: this.databaseUrl,
      MINISTRY_SCHEMA: this.deskMode ? this.deskSchema : this.namespace,
      MINISTRY_PORT: String(appPort),
      DO_NOT_TRACK: "1",
    });
    delete environment.MINISTRY_TEST_HOOK_DIR;
    if (options.testHooks) environment.MINISTRY_TEST_HOOK_DIR = this.logDirectory;
    this.appEnvironment = environment;
    const workers = process.env.MINISTRY_TEST_WORKERS;
    this.appArgs = workers
      ? [join(workers, this.deskMode ? "desk.js" : "index.js")]
      : this.deskMode
        ? ["packages/ministry/dist/desk.js"]
        : ["--import", "tsx", "packages/ministry/src/index.ts"];
    await writeFile(
      join(this.logDirectory, "runtime.json"),
      JSON.stringify({
        databaseUrl: this.databaseUrl,
        schema: this.deskSchema,
        appUrl: this.appUrl,
        inngestUrl: this.inngestUrl,
      }),
      { mode: 0o600 },
    );
    await this.restartApp();
    await this.background(
      "inngest",
      join(root, "node_modules/.bin/inngest"),
      [
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(inngestPort),
        "--no-discovery",
        "--poll-interval",
        "1",
        "--retry-interval",
        this.deskMode ? "5" : "1",
        ...(options.transport === "connect" ? [] : ["--sdk-url", `${this.appUrl}/api/inngest`]),
        "--connect-gateway-port",
        String(await unusedPort()),
        "--connect-gateway-grpc-port",
        String(await unusedPort()),
        "--connect-executor-grpc-port",
        String(await unusedPort()),
      ],
      environment,
    );
    await waitFor(
      "Dev Server registration",
      async () => {
        try {
          const response = await fetch(`${this.inngestUrl}/dev`, {
            signal: AbortSignal.timeout(1500),
          });
          const text = await response.text();
          return response.ok &&
            (this.deskMode
              ? text.includes("application-v1")
              : text.includes("p0-probe") &&
                text.includes("p0-archive") &&
                text.includes("p0-stamp"))
            ? true
            : undefined;
        } catch {
          return undefined;
        }
      },
      25000,
    );
  }

  private async background(name: string, program: string, args: string[], env: NodeJS.ProcessEnv) {
    const log = await open(join(this.logDirectory, `${name}.log`), "a");
    try {
      const child = spawn(program, args, {
        cwd: root,
        env,
        detached: true,
        stdio: ["ignore", log.fd, log.fd],
      });
      await once(child, "spawn");
      this.children.push(child);
      return child;
    } finally {
      await log.close();
    }
  }

  async stopApp(crash = false) {
    const child = this.appChild;
    if (!child) return;
    if (crash && child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      process.kill(-child.pid, "SIGKILL");
      await exited;
    } else await stopChild(child);
    const position = this.children.indexOf(child);
    if (position >= 0) this.children.splice(position, 1);
    this.appChild = undefined;
    return { exitCode: child.exitCode, signal: child.signalCode };
  }
  async restartApp(workflowVersion?: "v1" | "v2") {
    if (!this.appEnvironment) throw new Error("App environment is not initialized");
    if (workflowVersion) this.appEnvironment.MINISTRY_WORKFLOW_VERSION = workflowVersion;
    await this.stopApp();
    this.appChild = await this.background(
      "app",
      process.execPath,
      this.appArgs,
      this.appEnvironment,
    );
    await waitFor("app health", async () => {
      try {
        return (await fetch(`${this.appUrl}/healthz`, { signal: AbortSignal.timeout(1500) })).ok
          ? true
          : undefined;
      } catch {
        return undefined;
      }
    });
  }

  async send(name: string, data: Record<string, unknown>) {
    const response = await fetch(`${this.inngestUrl}/e/p0-local`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: randomUUID(), name, data }),
      signal: AbortSignal.timeout(remainingInScenario(3000)),
    });
    if (!response.ok) throw new Error(`Local event send failed: ${response.status}`);
  }

  private async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const response = await fetch(`${this.inngestUrl}/v0/gql`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(remainingInScenario(3000)),
    });
    const body = (await response.json()) as { data?: T; errors?: unknown };
    if (!response.ok || body.errors || !body.data)
      throw new Error(`Local GraphQL request failed: ${JSON.stringify(body.errors)}`);
    return body.data;
  }

  async runs(): Promise<Run[]> {
    const result: Run[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const data: {
        runs: {
          edges: { node: Run }[];
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
        };
      } = await this.graphql(
        `query { runs(first: 200, after: ${JSON.stringify(cursor)}, orderBy: [{field: QUEUED_AT, direction: ASC}], filter: {from: ${JSON.stringify(this.startedAt)}}) { pageInfo { hasNextPage endCursor } edges { node { id status function { slug } } } } }`,
      );
      result.push(...data.runs.edges.map((edge) => edge.node));
      if (!data.runs.pageInfo.hasNextPage) return result;
      if (!data.runs.pageInfo.endCursor || data.runs.pageInfo.endCursor === cursor)
        throw new Error("Invalid Dev Server cursor");
      cursor = data.runs.pageInfo.endCursor;
    }
    throw new Error("P0 run query exceeded bounded page count");
  }

  async cancelPending() {
    // Startup failure already closed the Dev Server. Preserve the original failure.
    if (this.cleanupPromise) return this.cleanupPromise;
    for (const run of await this.runs()) {
      if (["RUNNING", "QUEUED", "Running", "Queued"].includes(run.status)) {
        try {
          await this.graphql("mutation($id:ULID!){cancelRun(runID:$id){id}}", { id: run.id });
        } catch (error) {
          // CLI 1.53.0 can report RUNNING after metadata writes to an ended run.
          // Confirm the native trace ended; never suppress an unverified cancellation failure.
          const trace = await this.trace(run.id);
          if (!["COMPLETED", "FAILED", "CANCELLED"].includes(trace.status.toUpperCase()))
            throw error;
        }
      }
    }
  }

  async trace(runId: string): Promise<RunTrace> {
    const data = await this.graphql<{ runTrace: RunTrace }>(
      "query($id:String!){runTrace(runID:$id){name status stepOp childrenSpans{name status stepOp childrenSpans{name status stepOp}}}}",
      { id: runId },
    );
    return data.runTrace;
  }

  close(): Promise<void> {
    this.cleanupPromise ??= this.cleanup().catch((error: unknown) => {
      this.cleanupPromise = undefined;
      throw error;
    });
    return this.cleanupPromise;
  }

  private async cleanup() {
    const failures: unknown[] = [];
    for (const child of [...this.children].reverse()) {
      try {
        await stopChild(child);
        this.children.splice(this.children.indexOf(child), 1);
      } catch (error) {
        failures.push(error);
      }
    }
    // Keep storage available until all writers are stopped; retry only unfinished work.
    if (failures.length)
      throw new AggregateError(failures, "P0 cleanup incomplete; inspect local logs");
    if (this.deskMode && !this.deskDropped && this.databaseUrl) {
      const cleanup = new Pool({
        connectionString: this.databaseUrl,
        connectionTimeoutMillis: 3000,
      });
      try {
        await cleanup.query(`DROP SCHEMA IF EXISTS "${this.deskSchema}" CASCADE`);
        this.deskDropped = true;
      } finally {
        await cleanup.end();
      }
    }
    if (this.store) {
      if (!this.schemaDropped) {
        await this.store.drop();
        this.schemaDropped = true;
      }
      if (!this.storeClosed) {
        await this.store.close();
        this.storeClosed = true;
      }
    }
    if (this.pgDirectory && this.pgBin) {
      if (existsSync(join(this.pgDirectory, "postmaster.pid"))) {
        await command(
          join(this.pgBin, "pg_ctl"),
          ["-D", this.pgDirectory, "-m", "fast", "-w", "stop"],
          { quiet: true },
        );
      }
      // A failed stop retains the owned directory for a later close() attempt.
      await rm(this.pgDirectory, { recursive: true, force: true });
      this.pgDirectory = undefined;
    }
    process.off("SIGINT", this.interrupt);
    process.off("SIGTERM", this.interrupt);
  }
}
