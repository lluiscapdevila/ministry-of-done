import { NonRetriableError, RetryAfterError } from "inngest";
import type { CommandApi } from "../adapters/commands.js";
import type { JourneyLog } from "../adapters/postgres/journey.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { isTerminal } from "../domain/model.js";
import { correlationV2, parseEvent } from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import { withdrawnV2 } from "./events.js";
import { journeyDepartment, journeyInput } from "./journey-events.js";
import type { journeyObserver } from "./journey-observer.js";
import { claimWork, finishWork } from "./work.js";

export function createJourneyReview(
  client: ReturnType<typeof createDeskClient>,
  api: CommandApi,
  ledger: WorkflowLedger,
  log: JourneyLog,
  observer: ReturnType<typeof journeyObserver>,
) {
  const consultant = client.createFunction(
    { id: "journey-consultant-v1", retries: 2, middleware: [observer] },
    async ({ event, step, runId }) => {
      const data = parseEvent(journeyInput, event.data);
      await step.run("register-consultation", () =>
        log.fact(data.applicationId, runId, "consultation-registered"),
      );
      return step.run("assess-consultation", () =>
        assessConsultation(ledger, log, data.applicationId, runId),
      );
    },
  );
  const departments = (["records", "compliance", "legal"] as const).map((department) =>
    client.createFunction(
      {
        id: `journey-${department}-v1`,
        retries: 2,
        middleware: [observer],
        triggers: [
          { event: journeyDepartment.event, if: `event.data.department == '${department}'` },
        ],
        cancelOn: [{ event: withdrawnV2, if: correlationV2 }],
      },
      async ({ event, step }) => {
        const data = parseEvent(journeyInput, event.data);
        const app = await step.run("load-department", () => ledger.application(data.applicationId));
        if (isTerminal(app.status)) return { status: app.status };
        if (department === "legal")
          await step.invoke("consult-legal-specialist", {
            function: consultant,
            data,
            timeout: "25s",
          });
        if (department === "legal") await step.sleep("read-consultant-approval", "2s");
        return step.run("record-assessment", () =>
          api.perform(
            { applicationId: app.id, workflowVersion: "v2", effectName: "journey-assessment" },
            { kind: "record_report", department, approved: true },
          ),
        );
      },
    ),
  );
  return { consultant, functions: [consultant, ...departments] };
}

export async function assessConsultation(
  ledger: WorkflowLedger,
  log: JourneyLog,
  applicationId: string,
  runId: string,
) {
  const app = await ledger.application(applicationId);
  if (isTerminal(app.status)) throw new NonRetriableError("Application is terminal");
  const attempt = await claimWork(ledger, {
    applicationId: app.id,
    kind: "consultant",
    jobKey: "journey-legal",
    runId,
  });
  if (attempt.state === "cached") return "approved";
  if (attempt.state === "exhausted") throw new NonRetriableError("Consultant budget exhausted");
  const approved = attempt.ordinal === 3;
  await log.scene(app.id, runId, approved ? "consultant-back" : `consultant-${attempt.ordinal}`);
  await finishWork(ledger, attempt.id, approved);
  // Cloud's default backoff can outlast the caller's 25-second invoke window.
  if (!approved) throw new RetryAfterError("Scripted consultant connection failure", "3s");
  return "approved";
}
