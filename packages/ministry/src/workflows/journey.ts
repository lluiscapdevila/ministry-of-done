import type { CommandApi } from "../adapters/commands.js";
import type { JourneyLog } from "../adapters/postgres/journey.js";
import type { Recovery } from "../adapters/postgres/recovery.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { isTerminal } from "../domain/model.js";
import { correlationV2, parseEvent, type V2Signal, v2SignalSchema } from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import { requestedV2, resumedV2, withdrawnV2 } from "./events.js";
import { signJourney } from "./journey-approval.js";
import { completeJourney } from "./journey-completion.js";
import { createJourneyControls } from "./journey-controls.js";
import {
  type JourneyFlow,
  journeyData,
  queueJourney,
  registryJourney,
  reviewJourney,
  show,
} from "./journey-flow.js";
import { journeyObserver } from "./journey-observer.js";
import { createJourneyReview } from "./journey-review.js";

export function createJourney(
  client: ReturnType<typeof createDeskClient>,
  api: CommandApi,
  ledger: WorkflowLedger,
  log: JourneyLog,
  recovery: Recovery,
) {
  const observer = journeyObserver(log);
  const controls = createJourneyControls(client, api, ledger, log, observer);
  const review = createJourneyReview(client, api, ledger, log, observer);
  const application = client.createFunction(
    {
      id: "journey-v1",
      // Pinned SDK: a losing long wait must not block steps after the recovery race.
      optimizeParallelism: false,
      triggers: [requestedV2, resumedV2],
      retries: 2,
      middleware: [observer],
      cancelOn: [{ event: withdrawnV2, if: correlationV2 }],
      onFailure: async ({ event, step }) => {
        const parsed = v2SignalSchema.safeParse(event.data.event.data);
        if (!parsed.success) return;
        return step.run("record-journey-failure", () =>
          recordJourneyFailure(api, ledger, parsed.data, event.data.run_id),
        );
      },
    },
    async ({ event, step, runId }) => {
      const signal = parseEvent(v2SignalSchema, event.data);
      const current = await step.run("load-journey", () =>
        ledger.application(signal.applicationId),
      );
      if (current.scenario !== "ministry-journey-v1" || isTerminal(current.status))
        return { status: current.status };
      const f: JourneyFlow = { step, api, ledger, log, recovery, runId, data: journeyData(signal) };
      if (current.status === "queued" || current.status === "reviewing") {
        await reviewJourney(f);
        await queueJourney(f);
        await registryJourney(f);
      }
      const signed = await signJourney(f);
      if (signed.status !== "reflecting") return { status: signed.status };
      await step.sleep("allow-notice-cancellation", "1s");
      const noticeCancelled = await step.run("read-notice-cancellation", () =>
        log.hasNoticeCancellation(signal.applicationId),
      );
      if (noticeCancelled) await show(f, "cancel");
      await show(f, "reflection");
      const completed = await completeJourney(f, signed);
      if (completed.status !== "completed") return { status: completed.status };
      await show(f, "done");
      try {
        await step.invoke("request-redundant-completion", {
          function: controls.redundant,
          data: f.data,
          timeout: "15s",
        });
      } catch {
        await step.run("record-redundancy-return", () =>
          log.fact(signal.applicationId, runId, "redundancy-returned"),
        );
      }
      await show(f, "redundancy");
      await show(f, "evaluation");
      await step.run("record-journey-finished", () =>
        log.fact(signal.applicationId, runId, "journey-finished"),
      );
      return { status: "completed" };
    },
  );
  return { observer, functions: [application, ...review.functions, ...controls.functions] };
}

export async function recordJourneyFailure(
  api: CommandApi,
  ledger: WorkflowLedger,
  signal: V2Signal,
  runId: string,
) {
  const owner = await ledger.application(signal.applicationId);
  if (owner.scenario !== "ministry-journey-v1") return;
  return api.perform(
    {
      applicationId: signal.applicationId,
      workflowVersion: "v2",
      effectName: `journey-failed-${runId.toLowerCase()}`,
    },
    { kind: "fail", reason: "workflow_failed", triggerReceiptId: signal.receiptId },
  );
}
