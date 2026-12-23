import { type GetStepTools, type InngestFunction, NonRetriableError } from "inngest";
import { z } from "zod";
import type { CommandApi } from "../adapters/commands.js";
import type { Recovery } from "../adapters/postgres/recovery.js";
import { CommandError, type EffectContext } from "../application/contracts.js";
import { isTerminal } from "../domain/model.js";
import type { DeskHooks } from "../testing/desk-hooks.js";
import type { V2Signal } from "./contracts.js";
import { type createDeskClient, workflowPolicy } from "./desk-client.js";
import {
  type ApplicationSignal,
  applicationRequested,
  applicationResumed,
  applicationSigned,
  applicationWithdrawn,
} from "./events.js";

export function recordWorkflowFailure(
  api: CommandApi,
  signal: ApplicationSignal | V2Signal,
  runId: string,
) {
  return api.perform(
    {
      applicationId: signal.applicationId,
      workflowVersion: signal.workflowVersion,
      effectName: `workflow-failed-${runId.toLowerCase()}`,
    },
    { kind: "fail", reason: "workflow_failed", triggerReceiptId: signal.receiptId },
  );
}

export const signalSchema = z.strictObject({
  applicationId: z.string().uuid(),
  workflowVersion: z.literal("v1"),
  policyVersion: z.literal("v1"),
  receiptId: z.string().uuid(),
});
const correlation =
  "event.data.applicationId == async.data.applicationId && event.data.workflowVersion == async.data.workflowVersion && event.data.policyVersion == async.data.policyVersion";
async function finishReflection(
  step: GetStepTools<ReturnType<typeof createDeskClient>>,
  api: CommandApi,
  context: Pick<EffectContext, "applicationId" | "workflowVersion">,
  deadline: number,
) {
  for (let check = 0; check < workflowPolicy.completionChecks; check++) {
    await step.sleepUntil(
      `wait-for-reflection-deadline-${check}`,
      new Date(deadline + check * 1000),
    );
    const result = await step.run(`complete-application-${check}`, () =>
      api.perform(
        { ...context, effectName: `complete-application-${check}` },
        { kind: "complete" },
      ),
    );
    // The local scheduler can wake within the second before the DB deadline.
    // A later observation is a new intent; replaying the rejected receipt cannot make it succeed.
    if (result.receipt.outcome !== "not_due" || isTerminal(result.application.status))
      return { status: result.application.status, receiptId: result.receipt.id };
  }
  return step.run("record-reflection-budget", () =>
    api.perform(
      { ...context, effectName: "reflection-budget-exhausted" },
      { kind: "fail", reason: "budget_exhausted" },
    ),
  );
}
export function createApplicationFunctions(
  client: ReturnType<typeof createDeskClient>,
  api: CommandApi,
  recovery: Recovery,
  hooks: DeskHooks,
): InngestFunction.Any[] {
  const application = client.createFunction(
    {
      id: "application-v1",
      triggers: [applicationRequested, applicationResumed],
      retries: workflowPolicy.retries,
      cancelOn: [{ event: applicationWithdrawn, if: correlation }],
      onFailure: async ({ event, step }) => {
        const parsed = signalSchema.safeParse(event.data.event.data);
        if (!parsed.success) return { ignored: "invalid-original-event" };
        return step.run("record-workflow-failure", () =>
          recordWorkflowFailure(api, parsed.data, event.data.run_id),
        );
      },
    },
    async ({ event, step }) => {
      const parsed = signalSchema.safeParse(event.data);
      if (!parsed.success) throw new NonRetriableError("Invalid application event");
      const context = {
        applicationId: parsed.data.applicationId,
        workflowVersion: parsed.data.workflowVersion,
      };
      const observe = async () => {
        try {
          const snapshot = await api.inspect(context);
          await recovery.observe(context.applicationId);
          return snapshot;
        } catch (error) {
          if (error instanceof CommandError) throw new NonRetriableError(error.code);
          throw error;
        }
      };
      let { application: current } = await step.run("load-application", observe);
      if (isTerminal(current.status)) return { status: current.status };
      if (current.status === "queued")
        current = (
          await step.run("begin-review", () =>
            api.perform({ ...context, effectName: "begin-review" }, { kind: "begin_review" }),
          )
        ).application;
      if (current.status === "reviewing") {
        for (const department of current.policy.requiredDepartments) {
          await step.run(`record-${department}-assessment`, async () => {
            await hooks.assessment(context.applicationId);
            const result = await api.perform(
              { ...context, effectName: `assess-${department}` },
              { kind: "record_report", department, approved: true },
            );
            if (department === "records")
              await hooks.pause("after-assessment", context.applicationId);
            return result.receipt;
          });
        }
        current = (
          await step.run("join-assessments", () =>
            api.perform({ ...context, effectName: "join-assessments" }, { kind: "finish_review" }),
          )
        ).application;
      }
      for (
        let iteration = 0;
        iteration < workflowPolicy.signatureReads && current.status === "awaiting_signature";
        iteration++
      ) {
        const snapshot = await step.run(`read-signature-${iteration}`, async () => {
          const value = await observe();
          if (iteration === 0) await hooks.pause("before-signature-wait", context.applicationId);
          return value;
        });
        current = snapshot.application;
        if (current.status !== "awaiting_signature") break;
        if (snapshot.now >= (current.signatureDueAt ?? current.overallDueAt)) {
          current = (
            await step.run("expire-signature", () =>
              api.perform(
                { ...context, effectName: "expire-signature-deadline" },
                { kind: "expire" },
              ),
            )
          ).application;
          break;
        }
        const wake = await step.waitForEvent(`wait-signature-${iteration}`, {
          event: applicationSigned,
          timeout: workflowPolicy.signaturePoll,
          if: correlation,
        });
        await step.run(`observe-signature-wait-${iteration}`, () =>
          hooks.waited(context.applicationId, wake !== null),
        );
      }
      if (current.status === "awaiting_signature")
        return step.run("record-wait-budget", () =>
          api.perform(
            { ...context, effectName: "wait-budget-exhausted" },
            { kind: "fail", reason: "budget_exhausted" },
          ),
        );
      if (current.status !== "reflecting") return { status: current.status };
      return finishReflection(step, api, context, current.reflectionDueAt ?? current.overallDueAt);
    },
  );
  return [application];
}
