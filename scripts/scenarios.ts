import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertCounts, scenarios } from "../packages/ministry/src/testing/scenarios.js";
import { remainingUntil } from "./deadline.js";
import { LocalServices, type RunTrace, waitFor } from "./local-services.js";

const services = await new LocalServices().start();
const reports: unknown[] = [];
let suiteStatus = "failed";
try {
  const workbench = await fetch(services.appUrl, { signal: AbortSignal.timeout(3000) });
  assert.equal(workbench.status, 200);
  assert.match(await workbench.text(), /P0 workbench/);
  for (const scenario of scenarios) {
    const scenarioId = randomUUID();
    const started = Date.now();
    const deadline = started + scenario.timeoutMs;
    const before = new Set((await services.runs()).map((run) => run.id));
    try {
      for (const action of scenario.actions) {
        remainingUntil(deadline);
        switch (action.kind) {
          case "trigger":
            await services.send("ministry/p0.requested", { scenarioId, mode: action.mode });
            break;
          case "await-record":
            await waitFor(
              action.record,
              async () =>
                (await services.store.records(scenarioId)).some(
                  (record) => record.kind === action.record,
                )
                  ? true
                  : undefined,
              remainingUntil(deadline),
            );
            break;
          case "signal":
            await services.store.signal(scenarioId);
            await services.send("ministry/p0.signal", { scenarioId });
            break;
          case "cancel":
            await services.send("ministry/p0.cancelled", { scenarioId });
            break;
          case "batch":
            await services.send("ministry/p0.archive", { scenarioId, report: "architecture" });
            await services.send("ministry/p0.archive", { scenarioId, report: "finance" });
            break;
        }
      }
      const runs = await waitFor(
        `${scenario.id} terminal status`,
        async () => {
          const current = (await services.runs()).filter((run) => !before.has(run.id));
          const main = current.find((run) =>
            run.function.slug.endsWith(
              scenario.id === "separate-batching" ? "p0-archive" : "p0-probe",
            ),
          );
          return main && main.status.toUpperCase() === scenario.expected.terminal
            ? current
            : undefined;
        },
        remainingUntil(deadline),
      );
      const records = await services.store.records(scenarioId);
      const counts: Record<string, number> = {};
      for (const record of records) counts[record.kind] = (counts[record.kind] ?? 0) + 1;
      assertCounts(scenario, counts);
      if (scenario.id === "separate-batching") {
        const reports = records.find((record) => record.kind === "batch")?.value;
        assert.ok(Array.isArray(reports));
        assert.deepEqual([...reports].sort(), ["architecture", "finance"]);
      }
      if (scenario.id === "signature-in-gap" || scenario.id === "wait-timeout") {
        for (const record of records.filter((record) => record.kind === "wake-wait"))
          assert.deepEqual(record.value, { matched: false });
      }
      if (scenario.id.startsWith("experiment-")) {
        const explanation = records.find((record) => record.kind === "explanation")?.value;
        assert.ok(explanation && typeof explanation === "object" && "variant" in explanation);
        assert.equal(explanation.variant, scenario.id === "experiment-a" ? "plain" : "formal");
      }
      let signatureTrace: RunTrace | undefined;
      if (scenario.expected.steps) {
        const probeRun = runs.find((run) => run.function.slug.endsWith("p0-probe"));
        assert.ok(probeRun);
        signatureTrace = await services.trace(probeRun.id);
        assert.deepEqual(
          signatureTrace.childrenSpans
            .filter((span) => span.stepOp)
            .map(({ name, stepOp }) => ({ name, stepOp })),
          scenario.expected.steps,
        );
      }
      remainingUntil(deadline);
      const evidence = {
        scenario: scenario.id,
        version: scenario.version,
        seed: scenario.seed,
        durationMs: Date.now() - started,
        counts,
        runs,
        signatureTrace,
        status: "passed",
      };
      reports.push(evidence);
      console.log(`PASS ${scenario.id} (${evidence.durationMs} ms)`);
    } catch (error) {
      reports.push({
        scenario: scenario.id,
        version: scenario.version,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      await services.cancelPending();
    }
  }
  suiteStatus = "passed";
} finally {
  try {
    await writeFile(
      join(services.logDirectory, "results.json"),
      `${JSON.stringify({ phase: "P0", status: suiteStatus, cloud: "deferred-local-only", reports }, null, 2)}\n`,
    );
    console.log(`Evidence: ${services.logDirectory}/results.json`);
  } finally {
    await services.close();
  }
}
