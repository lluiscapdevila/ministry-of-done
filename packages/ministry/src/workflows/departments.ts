import { type InngestFunction, NonRetriableError } from "inngest";
import type { CommandApi } from "../adapters/commands.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { isTerminal } from "../domain/model.js";
import type { DeskHooks } from "../testing/desk-hooks.js";
import { profile } from "../ui/scenarios.js";
import { correlationV2, jobSchema, parseEvent } from "./contracts.js";
import type { createControls } from "./controls.js";
import type { createDeskClient } from "./desk-client.js";
import { departmentRequested, withdrawnV2 } from "./events.js";
import { claimWork, finishWork } from "./work.js";

export function createDepartments(
  client: ReturnType<typeof createDeskClient>,
  ledger: WorkflowLedger,
  api: CommandApi,
  controls: ReturnType<typeof createControls>,
  hooks: DeskHooks,
): InngestFunction.Any[] {
  const consultant = client.createFunction(
    { id: "consultant-v2", retries: 2 },
    async ({ event, step, runId }) => {
      const data = parseEvent(jobSchema, event.data);
      return step.run("assess-legal-request", async () => {
        const app = await ledger.application(data.applicationId);
        if (isTerminal(app.status)) throw new NonRetriableError("Application is terminal");
        const attempt = await claimWork(ledger, {
          applicationId: app.id,
          kind: "consultant",
          jobKey: "legal-assessment",
          runId,
        });
        if (attempt.state === "cached") return "approved";
        if (attempt.state === "exhausted")
          throw new NonRetriableError("Consultant budget exhausted");
        const approved = attempt.ordinal > profile(app.scenario).consultantFailures;
        await finishWork(ledger, attempt.id, approved);
        if (!approved) throw new Error("Scripted consultant failure");
        return "approved";
      });
    },
  );
  const departments = (["records", "compliance", "legal"] as const).map((department) =>
    client.createFunction(
      {
        id: `${department}-department-v2`,
        triggers: [
          { event: departmentRequested.event, if: `event.data.department == '${department}'` },
        ],
        retries: 2,
        cancelOn: [{ event: withdrawnV2, if: correlationV2 }],
      },
      async ({ event, step }) => {
        const data = parseEvent(jobSchema, event.data);
        const app = await step.run("load-department-request", () =>
          ledger.application(data.applicationId),
        );
        if (isTerminal(app.status) || app.status !== "reviewing") return { status: app.status };
        if (app.sessionId !== data.sessionKey || data.department !== department)
          throw new NonRetriableError("Invalid department request");
        const fixture = profile(app.scenario);
        if (department === "legal" && fixture.omitLegal) return { omitted: true };
        if (department === "legal")
          await step.invoke("consult-legal-specialist", {
            function: consultant,
            data,
            timeout: "20s",
          });
        await step.invoke("obtain-permit", { function: controls.permit, data, timeout: "20s" });
        await step.invoke("stamp-assessment", { function: controls.stamp, data, timeout: "20s" });
        return step.run("record-department-assessment", async () => {
          const result = await api.perform(
            { applicationId: app.id, workflowVersion: "v2", effectName: `assess-${department}` },
            {
              kind: "record_report",
              department,
              approved: !(department === "legal" && fixture.rejectLegal),
            },
          );
          if (department === "records") await hooks.pause("after-v2-assessment", app.id);
          return result.receipt;
        });
      },
    ),
  );
  return [consultant, ...departments];
}
