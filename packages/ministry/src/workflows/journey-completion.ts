import type { Application } from "../domain/model.js";
import { workflowPolicy } from "./desk-client.js";
import type { JourneyFlow } from "./journey-flow.js";

export async function completeJourney(f: JourneyFlow, current: Application) {
  const context = { applicationId: current.id, workflowVersion: "v2" as const };
  for (let check = 0; check < workflowPolicy.completionChecks; check++) {
    await f.step.sleepUntil(
      `wait-reflection-${check}`,
      new Date((current.reflectionDueAt ?? current.overallDueAt) + check * 1000),
    );
    const result = await f.step.run(`complete-checkbox-${check}`, () =>
      f.api.perform({ ...context, effectName: `journey-complete-${check}` }, { kind: "complete" }),
    );
    if (result.receipt.outcome !== "not_due") return result.application;
  }
  return (
    await f.step.run("fail-reflection-budget", () =>
      f.api.perform(
        { ...context, effectName: "journey-reflection-budget" },
        { kind: "fail", reason: "budget_exhausted" },
      ),
    )
  ).application;
}
