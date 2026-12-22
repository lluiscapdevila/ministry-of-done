import type { GetStepTools, InngestFunction } from "inngest";
import type { CommandApi } from "../adapters/commands.js";
import type { Recovery } from "../adapters/postgres/recovery.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import type { Application } from "../domain/model.js";
import { isTerminal } from "../domain/model.js";
import type { DeskHooks } from "../testing/desk-hooks.js";
import { correlationV2, parseEvent, type V2Signal, v2SignalSchema } from "./contracts.js";
import { type createDeskClient, workflowPolicy } from "./desk-client.js";
import {
  departmentRequested,
  reportRecorded,
  requestedV2,
  resumedV2,
  signedV2,
  withdrawnV2,
} from "./events.js";

type Steps = GetStepTools<ReturnType<typeof createDeskClient>>;
type Context = { applicationId: string; workflowVersion: "v2" };
async function joinReports(
  step: Steps,
  recovery: Recovery,
  api: CommandApi,
  ledger: WorkflowLedger,
  hooks: DeskHooks,
  context: Context,
  runId: string,
) {
  for (let check = 0; check < 20; check++) {
    const result = await step.run(`join-reports-${check}`, async () => {
      await recovery.observe(context.applicationId);
      const result = await api.perform(
        { ...context, effectName: `join-reports-${runId.toLowerCase()}-${check}` },
        { kind: "finish_review" },
      );
      await ledger.observe(context.applicationId, runId, `join-${check}`, {
        outcome: result.receipt.outcome,
        status: result.application.status,
        missing: result.application.policy.requiredDepartments.filter(
          (department) =>
            !result.application.reports.some(
              (report) => report.department === department && report.approved,
            ),
        ),
      });
      return result.application;
    });
    if (result.status !== "reviewing") return result;
    if (check === 0)
      await step.run("prepare-review-wait", () =>
        hooks.pause("before-v2-review-wait", context.applicationId),
      );
    const wake = await step.waitForEvent(`wait-reports-${check}`, {
      event: reportRecorded,
      timeout: "2s",
      if: correlationV2,
    });
    await step.run(`observe-report-wake-${check}`, () =>
      ledger.observe(context.applicationId, runId, `report-wake-${check}`, {
        matched: wake !== null,
      }),
    );
  }
  return (
    await step.run("fail-review-budget", () =>
      api.perform(
        { ...context, effectName: "review-budget-exhausted" },
        { kind: "fail", reason: "budget_exhausted" },
      ),
    )
  ).application;
}
async function awaitSignature(
  step: Steps,
  api: CommandApi,
  recovery: Recovery,
  hooks: DeskHooks,
  context: Context,
  initial: Application,
) {
  let current = initial;
  for (
    let check = 0;
    check < workflowPolicy.signatureReads && current.status === "awaiting_signature";
    check++
  ) {
    const snapshot = await step.run(`read-signature-${check}`, async () => {
      const snapshot = await api.inspect(context);
      await recovery.observe(context.applicationId);
      if (check === 0) await hooks.pause("before-v2-signature-wait", context.applicationId);
      return snapshot;
    });
    current = snapshot.application;
    if (current.status !== "awaiting_signature") break;
    if (snapshot.now >= (current.signatureDueAt ?? current.overallDueAt))
      return (
        await step.run("expire-signature", () =>
          api.perform({ ...context, effectName: "expire-signature-deadline" }, { kind: "expire" }),
        )
      ).application;
    const wake = await step.waitForEvent(`wait-signature-${check}`, {
      event: signedV2,
      timeout: "2s",
      if: correlationV2,
    });
    await step.run(`observe-signature-wait-${check}`, () =>
      hooks.waited(context.applicationId, wake !== null),
    );
  }
  if (current.status === "awaiting_signature")
    return (
      await step.run("fail-signature-budget", () =>
        api.perform(
          { ...context, effectName: "wait-budget-exhausted" },
          { kind: "fail", reason: "budget_exhausted" },
        ),
      )
    ).application;
  return current;
}
async function reflect(step: Steps, api: CommandApi, context: Context, current: Application) {
  if (current.status !== "reflecting") return { status: current.status };
  for (let check = 0; check < workflowPolicy.completionChecks; check++) {
    await step.sleepUntil(
      `wait-reflection-${check}`,
      new Date((current.reflectionDueAt ?? current.overallDueAt) + check * 1000),
    );
    const result = await step.run(`complete-application-${check}`, () =>
      api.perform(
        { ...context, effectName: `complete-application-${check}` },
        { kind: "complete" },
      ),
    );
    if (result.receipt.outcome !== "not_due") return { status: result.application.status };
  }
  return step.run("fail-reflection-budget", () =>
    api.perform(
      { ...context, effectName: "reflection-budget-exhausted" },
      { kind: "fail", reason: "budget_exhausted" },
    ),
  );
}
async function fanOut(step: Steps, signal: V2Signal, app: Application) {
  return step.sendEvent(
    "request-department-reports",
    app.policy.requiredDepartments.map((department) =>
      departmentRequested.create({
        ...signal,
        department,
        sessionKey: app.sessionId,
        jobKey: "assessment",
        minister: false,
      }),
    ),
  );
}
export function createApplicationV2(
  client: ReturnType<typeof createDeskClient>,
  api: CommandApi,
  recovery: Recovery,
  ledger: WorkflowLedger,
  hooks: DeskHooks,
): InngestFunction.Any {
  const application = client.createFunction(
    {
      id: "application-v2",
      triggers: [requestedV2, resumedV2],
      retries: 2,
      cancelOn: [{ event: withdrawnV2, if: correlationV2 }],
      onFailure: async ({ event, step }) => {
        const parsed = v2SignalSchema.safeParse(event.data.event.data);
        if (!parsed.success) return { ignored: "invalid-original-event" };
        return step.run("record-workflow-failure", async () => {
          const owner = await ledger.application(parsed.data.applicationId);
          if (owner.scenario === "ministry-journey-v1") return { ignored: "different-scenario" };
          return api.perform(
            {
              applicationId: parsed.data.applicationId,
              workflowVersion: "v2",
              effectName: `workflow-failed-${event.data.run_id.toLowerCase()}`,
            },
            { kind: "fail", reason: "workflow_failed" },
          );
        });
      },
    },
    async ({ event, step, runId }) => {
      const signal = parseEvent(v2SignalSchema, event.data);
      const context: Context = { applicationId: signal.applicationId, workflowVersion: "v2" };
      let current: Application = (
        await step.run("load-application", async () => {
          const snapshot = await api.inspect(context);
          await recovery.observe(context.applicationId);
          return snapshot;
        })
      ).application;
      if (current.scenario === "ministry-journey-v1" || isTerminal(current.status))
        return { status: current.status };
      if (current.status === "queued")
        current = (
          await step.run("begin-review", () =>
            api.perform({ ...context, effectName: "begin-review" }, { kind: "begin_review" }),
          )
        ).application;
      if (current.status === "reviewing") {
        await fanOut(step, signal, current);
        await step.run("prepare-report-join", () =>
          hooks.pause("before-v2-join", context.applicationId),
        );
        current = await joinReports(step, recovery, api, ledger, hooks, context, runId);
      }
      current = await awaitSignature(step, api, recovery, hooks, context, current);
      return reflect(step, api, context, current);
    },
  );
  return application;
}
