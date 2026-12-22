import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { type Browser, chromium } from "playwright";
import { createCommands } from "../../packages/ministry/src/adapters/commands.js";
import { PostgresMinistryStore } from "../../packages/ministry/src/adapters/postgres/store.js";
import { WorkflowLedger } from "../../packages/ministry/src/adapters/postgres/workflow-ledger.js";
import { policyV1, requestApplication } from "../../packages/ministry/src/domain/model.js";
import { transition } from "../../packages/ministry/src/domain/transitions.js";
import type { DeskResult, DeskSnapshot } from "../../packages/ministry/src/ui/contracts.js";
import type { DeskProfile } from "../../packages/ministry/src/ui/scenarios.js";
import { remainingInScenario, runBefore, scenarioDeadline } from "../deadline.js";
import { armHook, readyHook } from "../hook-files.js";
import { LocalServices, waitFor } from "../local-services.js";
import { reflectingFixture } from "../reflecting-fixture.js";

export class P3Harness {
  readonly services = new LocalServices();
  pool!: Pool;
  private readonly browsers = new Set<Browser>();
  remaining(maximum = 15000) {
    return remainingInScenario(maximum);
  }
  waitFor<T>(description: string, predicate: () => Promise<T | undefined>, timeoutMs = 15000) {
    return waitFor(
      description,
      async () => {
        this.remaining();
        return predicate();
      },
      this.remaining(timeoutMs),
    );
  }
  async browser() {
    const browser = await chromium.launch({ timeout: this.remaining(30000) });
    this.browsers.add(browser);
    browser.once("disconnected", () => this.browsers.delete(browser));
    try {
      this.remaining();
    } catch (error) {
      await browser.close();
      throw error;
    }
    return browser;
  }
  async interrupt() {
    const results = await scenarioDeadline.run(Date.now() + 10000, () =>
      Promise.allSettled([
        ...[...this.browsers].map((browser) => browser.close()),
        this.services.cancelPending(),
      ]),
    );
    const errors = results
      .filter((result) => result.status === "rejected")
      .map((result) => result.reason);
    if (errors.length) throw new AggregateError(errors, "Scenario interruption failed");
  }
  async withDeadline<T>(deadline: number, work: () => Promise<T>) {
    // An undrained continuation keeps its expired budget; cleanup runs outside it.
    return scenarioDeadline.run(deadline, () =>
      runBefore(deadline, work, () => scenarioDeadline.exit(() => this.interrupt())),
    );
  }
  async start() {
    await this.services.start({ mode: "desk", testHooks: true });
    this.pool = new Pool({
      connectionString: this.services.databaseUrl,
      max: 8,
      connectionTimeoutMillis: 3000,
      statement_timeout: 10000,
    });
  }
  sql(query: string, values: unknown[] = []) {
    this.remaining();
    return this.pool.query(query.replaceAll("@", `"${this.services.deskSchema}".`), values);
  }
  commands(version: "v1" | "v2" = "v2") {
    return createCommands(
      new PostgresMinistryStore(this.pool, this.services.deskSchema, { admission: "test-bypass" }),
      version,
    );
  }
  ledger() {
    return new WorkflowLedger(this.pool, this.services.deskSchema);
  }
  async visitor() {
    const response = await fetch(`${this.services.appUrl}/api/session`, {
      method: "POST",
      headers: { origin: this.services.appUrl, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(this.remaining(5000)),
    });
    assert.equal(response.status, 201, await response.text());
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    return new Visitor(this, cookie);
  }
  arm(name: string, value = "armed") {
    return armHook(this.services.logDirectory, name, value);
  }
  ready(name: string) {
    return readyHook<{ applicationId: string }>(this.services.logDirectory, name, this.remaining());
  }
  async release(name: string) {
    await writeFile(join(this.services.logDirectory, `${name}.release`), "release");
  }
  async disarm(name: string) {
    await rm(join(this.services.logDirectory, `${name}.arm`), { force: true });
  }
  signal(applicationId: string) {
    return {
      applicationId,
      workflowVersion: "v2" as const,
      policyVersion: "v1" as const,
      receiptId: randomUUID(),
    };
  }
  async job(
    applicationId: string,
    jobKey: "demo-blocker" | "demo-routine" | "demo-minister" | "demo-other",
    department = "records",
  ) {
    const app = await this.ledger().application(applicationId);
    return {
      ...this.signal(applicationId),
      sessionKey: app.sessionId,
      jobKey,
      department,
      minister: jobKey === "demo-minister",
    };
  }
  async seedReview(timing: { overallMs?: number; reviewMs?: number }) {
    const store = new PostgresMinistryStore(this.pool, this.services.deskSchema, {
      admission: "test-bypass",
    });
    const owner = await this.commands().createSession();
    const now = await store.transaction((tx) => tx.now());
    let app = requestApplication(randomUUID(), owner.sessionId, now, {
      scenario: "missing-report",
      workflowVersion: "v2",
      policy: { ...policyV1, ...timing },
    });
    app = transition(app, { kind: "begin_review" }, now).application;
    for (const department of ["records", "compliance"] as const)
      app = transition(app, { kind: "record_report", department, approved: true }, now).application;
    await store.transaction((tx) => tx.insertApplication(app));
    return app;
  }
  async seedClosed() {
    const store = new PostgresMinistryStore(this.pool, this.services.deskSchema, {
      admission: "test-bypass",
    });
    const api = this.commands();
    const owner = await api.createSession();
    const now = await store.transaction((tx) => tx.now());
    let app = reflectingFixture(randomUUID(), owner.sessionId, now);
    app = transition(app, { kind: "complete" }, now - 7000).application;
    await store.transaction((tx) => tx.insertApplication(app));
    return { app, owner };
  }
  async count(id: string, kind: string) {
    return (
      await this.sql(
        "SELECT count(*)::int AS n FROM @audit_entries WHERE application_id=$1 AND kind=$2",
        [id, kind],
      )
    ).rows[0].n as number;
  }
  async close() {
    const errors: unknown[] = [];
    for (const close of [
      () => this.interrupt(),
      () => this.pool?.end(),
      () => this.services.close(),
    ]) {
      try {
        await close();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Harness cleanup failed");
  }
}
export class Visitor {
  readonly ids: string[] = [];
  constructor(
    readonly h: P3Harness,
    readonly cookie: string,
  ) {}
  async http(path: string, body?: unknown) {
    return fetch(`${this.h.services.appUrl}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie: this.cookie,
        origin: this.h.services.appUrl,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(this.h.remaining(5000)),
    });
  }
  async create(profile: DeskProfile = "standard") {
    const response = await this.http("/api/applications", {
      commandId: randomUUID(),
      scenario: profile,
    });
    assert.equal(response.status, 202, await response.clone().text());
    const result = (await response.json()) as DeskResult;
    this.ids.push(result.application.id);
    return result.application.id;
  }
  async mutate(id: string, path: string, commandId = randomUUID()) {
    const response = await this.http(`/api/applications/${id}/${path}`, { commandId });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()) as DeskResult;
  }
  async status(id: string, expected: string) {
    return this.h.waitFor(
      `status ${expected}`,
      async () => {
        const response = await this.http(`/api/applications/${id}`);
        assert.equal(response.status, 200);
        const value = (await response.json()) as DeskSnapshot;
        if (
          ["failed", "expired", "rejected", "withdrawn"].includes(value.status) &&
          value.status !== expected
        )
          throw new Error(`Unexpected ${value.status}; expected ${expected}`);
        return value.status === expected ? value : undefined;
      },
      45000,
    );
  }
  async complete(id: string) {
    await this.status(id, "awaiting_signature");
    await this.mutate(id, "signature");
    await this.status(id, "completed");
  }
  async cleanup() {
    for (const id of this.ids)
      await this.http(`/api/applications/${id}/withdrawal`, { commandId: randomUUID() });
  }
}
