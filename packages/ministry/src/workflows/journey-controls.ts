import { setTimeout as delay } from "node:timers/promises";
import { NonRetriableError } from "inngest";
import { z } from "zod";
import type { CommandApi } from "../adapters/commands.js";
import type { JourneyLog } from "../adapters/postgres/journey.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { correlationV2, parseEvent } from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import { signedV2, withdrawnV2 } from "./events.js";
import {
  journeyArchive,
  journeyInput,
  journeyInquiry,
  journeyNotice,
  journeyPermit,
  journeyStamp,
} from "./journey-events.js";
import type { journeyObserver } from "./journey-observer.js";
import { claimWork, finishWork } from "./work.js";

export function createJourneyControls(
  client: ReturnType<typeof createDeskClient>,
  api: CommandApi,
  ledger: WorkflowLedger,
  log: JourneyLog,
  observer: ReturnType<typeof journeyObserver>,
) {
  const stamp = client.createFunction(
    {
      id: "journey-stamp-v1",
      triggers: [journeyStamp],
      retries: 2,
      middleware: [observer],
      concurrency: { limit: 1, key: "event.data.applicationId + ':' + event.data.department" },
      priority: { run: "event.data.job == 'minister' ? 120 : 0" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(journeyInput, event.data);
      return step.run("stamp-paper", async () => {
        const attempt = await claimWork(ledger, {
          applicationId: data.applicationId,
          kind: "stamp",
          jobKey: `journey-${data.department}-${data.job}`,
          runId,
        });
        if (attempt.state === "cached") return "stamped";
        if (attempt.state === "exhausted") throw new NonRetriableError("Stamp budget exhausted");
        if (data.job === "first") await log.holdDesk(data.applicationId);
        else await delay(350);
        await finishWork(ledger, attempt.id, true);
        return "stamped";
      });
    },
  );
  const permit = client.createFunction(
    {
      id: "journey-permit-v1",
      triggers: [journeyPermit],
      retries: 2,
      middleware: [observer],
      throttle: { limit: 1, period: "3s", burst: 0, key: "event.data.applicationId" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(journeyInput, event.data);
      return step.run("issue-permit", async () => {
        const attempt = await claimWork(ledger, {
          applicationId: data.applicationId,
          kind: "permit",
          jobKey: `journey-${data.department}`,
          runId,
        });
        if (attempt.state === "exhausted") throw new NonRetriableError("Permit budget exhausted");
        if (attempt.state === "started") await finishWork(ledger, attempt.id, true);
        return "permitted";
      });
    },
  );
  const inquiry = client.createFunction(
    {
      id: "journey-inquiry-v1",
      triggers: [journeyInquiry],
      retries: 2,
      middleware: [observer],
      debounce: { period: "2s", key: "event.data.applicationId" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(journeyInput, event.data);
      return step.run("reply-once", () =>
        log.fact(data.applicationId, runId, "inquiry-reply", { sequence: data.sequence }),
      );
    },
  );
  const archive = client.createFunction(
    {
      id: "journey-archive-v1",
      triggers: [journeyArchive],
      retries: 2,
      middleware: [observer],
      batchEvents: { maxSize: 3, timeout: "3s", key: "event.data.applicationId" },
    },
    async ({ events, step, runId }) => {
      const reports = events.map((event) => parseEvent(journeyInput, event.data));
      const first = reports[0];
      if (!first || reports.some((row) => row.applicationId !== first.applicationId))
        throw new NonRetriableError("Invalid dossier");
      await step.run("record-native-batch", async () => {
        await log.fact(first.applicationId, runId, "archive-inputs", {
          departments: reports.map((row) => row.department),
        });
        await ledger.batch(first.applicationId, runId, reports.length);
      });
      for (const department of new Set(reports.map((row) => row.department)))
        await step.run(`archive-${department}`, () =>
          ledger.archive(first.applicationId, department, runId),
        );
      return { size: reports.length };
    },
  );
  const redundant = client.createFunction(
    { id: "journey-redundancy-v1", retries: 2, middleware: [observer] },
    async ({ event, step }) => {
      const data = parseEvent(journeyInput, event.data);
      return step.run("reject-second-completion", async () => {
        const result = await api.perform(
          {
            applicationId: data.applicationId,
            workflowVersion: "v2",
            effectName: "journey-redundant-completion",
          },
          { kind: "complete" },
        );
        if (result.receipt.outcome !== "accepted")
          throw new NonRetriableError(result.receipt.outcome);
        return result.receipt;
      });
    },
  );
  return {
    redundant,
    functions: [
      stamp,
      permit,
      inquiry,
      archive,
      redundant,
      ...noticeFunctions(client, ledger, log, observer),
    ],
  };
}

function noticeFunctions(
  client: ReturnType<typeof createDeskClient>,
  ledger: WorkflowLedger,
  log: JourneyLog,
  observer: ReturnType<typeof journeyObserver>,
) {
  const notice = client.createFunction(
    {
      id: "journey-notice-v1",
      triggers: [journeyNotice],
      retries: 2,
      middleware: [observer],
      cancelOn: [signedV2, withdrawnV2].map((event) => ({
        event,
        if: correlationV2,
      })),
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(journeyInput, event.data);
      const app = await step.run("prepare-overdue-notice", () =>
        ledger.application(data.applicationId),
      );
      if (app.status !== "reviewing" && app.status !== "awaiting_signature")
        return { status: app.status };
      const [wake] = await Promise.all([
        step.sleepUntil(
          { id: "wait-notice-deadline", parallelMode: "race" },
          new Date(app.overallDueAt),
        ),
        (async () => {
          await step.sleep({ id: "acknowledge-sleep-registration", parallelMode: "race" }, "1s");
          await step.run("record-notice-ready", () => log.fact(app.id, runId, "notice-ready"));
        })(),
      ]);
      await step.run("record-notice-delivery", async () => {
        const current = await ledger.application(app.id);
        return log.fact(
          app.id,
          runId,
          current.status === "awaiting_signature" ? "notice-delivered" : "notice-suppressed",
        );
      });
      return wake;
    },
  );
  const cancelled = client.createFunction(
    {
      id: "journey-cancellation-evidence-v1",
      retries: 2,
      triggers: [
        {
          event: "inngest/function.cancelled",
          if: "event.data.function_id == 'ministry-of-done-journey-notice-v1'",
        },
      ],
    },
    async ({ event, step }) => {
      const data = parseEvent(z.object({ run_id: z.string().min(1).max(100) }), event.data);
      return step.run("record-native-cancellation", () => log.cancelled(data.run_id));
    },
  );
  return [notice, cancelled];
}
