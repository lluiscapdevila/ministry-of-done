import type { DepartmentScenario } from "../../packages/ministry/src/testing/department-scenarios.js";
import { ScenarioReport } from "../scenario-report.js";
import { applicationActions } from "./application-scenarios.js";
import { assertOutcome } from "./assertions.js";
import { browserScenario } from "./browser-scenario.js";
import { controlActions } from "./control-scenarios.js";
import type { P3Harness, Visitor } from "./harness.js";

async function evidence(h: P3Harness, existing?: Set<string>, prior?: Set<string>) {
  const applications = existing
    ? (await h.sql("SELECT id,status,workflow_version FROM @applications")).rows.filter(
        (row) => !existing.has(row.id),
      )
    : [];
  const runs = prior ? (await h.services.runs()).filter((run) => !prior.has(run.id)) : [];
  return {
    applications: await Promise.all(
      applications.map(async (app) => ({ ...app, evidence: await h.ledger().evidence(app.id) })),
    ),
    runs: await Promise.all(
      runs.map(async (run) => ({ ...run, trace: await h.services.trace(run.id) })),
    ),
  };
}
// Both the local demo command and CI call this exact driver and assertion set.
export async function runScenario(h: P3Harness, definition: DepartmentScenario) {
  const report = new ScenarioReport(h.services.logDirectory, definition);
  let visitor: Visitor | undefined,
    existing: Set<string> | undefined,
    prior: Set<string> | undefined,
    observed: unknown;
  try {
    await h.withDeadline(report.started + definition.deadlineMs, async () => {
      const active = await h.visitor();
      visitor = active;
      prior = new Set((await h.services.runs()).map((run) => run.id));
      existing = new Set((await h.sql("SELECT id FROM @applications")).rows.map((row) => row.id));
      for (const action of definition.actions) {
        const implementation =
          applicationActions[action] ??
          controlActions[action] ??
          (action === "browser" ? browserScenario : undefined);
        if (!implementation) throw new Error(`Unknown scenario action ${action}`);
        h.remaining();
        await implementation(h, active, definition);
      }
      const ids = (await h.sql("SELECT id FROM @applications")).rows
        .map((row) => row.id as string)
        .filter((id) => !existing?.has(id));
      observed = await assertOutcome(h, definition, ids);
    });
  } catch (error) {
    report.fail(error);
  }
  report.beginCleanup();
  for (const fault of definition.faults) {
    await report.attempt(() => h.disarm(fault));
    await report.attempt(() => h.release(fault));
  }
  if (definition.actions.includes("upgrade"))
    await report.attempt(() => h.services.restartApp("v2"));
  if (visitor) {
    const active = visitor;
    await report.attempt(() => active.cleanup());
  }
  const details = await report.attempt(() => evidence(h, existing, prior));
  await report.interrupt(() => h.interrupt());
  await report.write({ observed, ...details });
}
