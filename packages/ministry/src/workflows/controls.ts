import { NonRetriableError } from "inngest";
import type { CommandApi } from "../adapters/commands.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import type { DeskHooks } from "../testing/desk-hooks.js";
import {
  inquirySchema,
  jobSchema,
  parseEvent,
  reportSchema,
  v2SignalSchema,
  type WorkJob,
} from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import {
  completionChecked,
  inquiryRequested,
  permitRequested,
  reportRecorded,
  stampRequested,
} from "./events.js";
import { claimWork, finishWork } from "./work.js";

async function ownedJob(ledger: WorkflowLedger, data: WorkJob) {
  const application = await ledger.application(data.applicationId);
  if (application.sessionId !== data.sessionKey) throw new NonRetriableError("Invalid queue owner");
  return application;
}
export function createControls(
  client: ReturnType<typeof createDeskClient>,
  ledger: WorkflowLedger,
  api: CommandApi,
  hooks: DeskHooks,
) {
  const stamp = client.createFunction(
    {
      id: "stamp-v2",
      triggers: [stampRequested],
      retries: 2,
      concurrency: { limit: 1, key: "event.data.department + ':' + event.data.sessionKey" },
      priority: { run: "event.data.minister == true ? 120 : 0" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(jobSchema, event.data);
      return step.run("stamp-report", async () => {
        await ownedJob(ledger, data);
        const attempt = await claimWork(ledger, {
          applicationId: data.applicationId,
          kind: "stamp",
          jobKey: `${data.department}-${data.jobKey}`,
          runId,
        });
        if (attempt.state === "exhausted") throw new NonRetriableError("Stamp budget exhausted");
        if (attempt.state === "cached") return "stamped";
        if (data.jobKey === "demo-blocker") await hooks.pause("stamp-active", data.applicationId);
        await finishWork(ledger, attempt.id, true);
        return "stamped";
      });
    },
  );
  const permit = client.createFunction(
    {
      id: "permit-v2",
      triggers: [permitRequested],
      retries: 2,
      throttle: { limit: 1, period: "3s", burst: 0, key: "event.data.sessionKey" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(jobSchema, event.data);
      return step.run("issue-permit", async () => {
        await ownedJob(ledger, data);
        const attempt = await claimWork(ledger, {
          applicationId: data.applicationId,
          kind: "permit",
          jobKey: `${data.department}-${data.jobKey}`,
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
      id: "inquiry-v2",
      triggers: [inquiryRequested],
      retries: 2,
      debounce: { period: "2s", key: "event.data.applicationId" },
    },
    async ({ event, step, runId }) => {
      const data = parseEvent(inquirySchema, event.data);
      return step.run("answer-latest-inquiry", async () => {
        await ledger.application(data.applicationId);
        return ledger.reply(data.applicationId, runId);
      });
    },
  );
  const archive = client.createFunction(
    {
      id: "archive-v2",
      triggers: [reportRecorded],
      retries: 2,
      batchEvents: { maxSize: 3, timeout: "3s", key: "event.data.applicationId" },
    },
    async ({ events, step, runId }) => {
      const reports = events.map((event) => parseEvent(reportSchema, event.data));
      const first = reports[0];
      if (!first || reports.some((report) => report.applicationId !== first.applicationId))
        throw new NonRetriableError("Invalid dossier");
      if ((await ledger.application(first.applicationId)).scenario === "ministry-journey-v1")
        return { deferred: "journey archive" };
      await step.run("open-dossier", async () => {
        await ledger.application(first.applicationId);
        return ledger.batch(first.applicationId, runId, reports.length);
      });
      for (const department of new Set(reports.map((report) => report.department)))
        await step.run(`archive-${department}-report`, () =>
          ledger.archive(first.applicationId, department, runId),
        );
      return { size: reports.length };
    },
  );
  const validation = client.createFunction(
    { id: "completion-check-v2", triggers: [completionChecked], retries: 2 },
    async ({ event, step, runId }) => {
      const data = parseEvent(v2SignalSchema, event.data);
      const result = await step.run("reject-new-completion", async () => {
        await ledger.application(data.applicationId);
        const attempt = await claimWork(ledger, {
          applicationId: data.applicationId,
          kind: "validation",
          jobKey: "already-done",
          runId,
        });
        const result = await api.perform(
          {
            applicationId: data.applicationId,
            workflowVersion: "v2",
            effectName: "check-completed-application",
          },
          { kind: "complete" },
        );
        if (attempt.state === "started") await finishWork(ledger, attempt.id, false);
        return result.receipt;
      });
      if (result.outcome !== "accepted") throw new NonRetriableError(result.outcome);
      return result;
    },
  );
  return { stamp, permit, functions: [stamp, permit, inquiry, archive, validation] };
}
