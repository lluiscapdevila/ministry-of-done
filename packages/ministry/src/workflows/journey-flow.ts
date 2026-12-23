import type { GetStepTools } from "inngest";
import type { CommandApi } from "../adapters/commands.js";
import type { JourneyLog } from "../adapters/postgres/journey.js";
import type { Recovery } from "../adapters/postgres/recovery.js";
import type { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { type Application, isTerminal, policyV1 } from "../domain/model.js";
import type { V2Signal } from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import {
  type JourneyInput,
  journeyArchive,
  journeyDepartment,
  journeyInquiry,
  journeyPermit,
  journeyStamp,
} from "./journey-events.js";

const departments = policyV1.requiredDepartments;
export type JourneyStep = GetStepTools<ReturnType<typeof createDeskClient>>;
export type JourneyFlow = {
  step: JourneyStep;
  api: CommandApi;
  log: JourneyLog;
  ledger: WorkflowLedger;
  recovery: Recovery;
  data: JourneyInput;
  runId: string;
};
export async function show(f: JourneyFlow, scene: string) {
  await f.step.run(`show-${scene}`, () => f.log.scene(f.data.applicationId, f.runId, scene));
  // Keep the contested queue and the duplicate denial readable. The rest
  // of the paperwork remains visible while its native work runs.
  const linger = ["minister", "ink", "redundancy"].includes(scene);
  await f.step.sleep(`read-${scene}-paperwork`, linger ? "2s" : "1s");
}
export async function awaitEvidence(
  f: JourneyFlow,
  name: string,
  check: (application: Application) => boolean | Promise<boolean>,
  limit = 30,
) {
  for (let n = 0; n < limit; n++) {
    const done = await f.step.run(`check-${name}-${n}`, async () => {
      const app = await f.ledger.application(f.data.applicationId);
      if (isTerminal(app.status) && app.status !== "completed")
        throw new Error(`Application ${app.status}`);
      await f.recovery.observe(app.id);
      return check(app);
    });
    if (done) return;
    await f.step.sleep(`wait-evidence-${name}-${n}`, "1s");
  }
  throw new Error(`Journey evidence deadline: ${name}`);
}
export async function reviewJourney(f: JourneyFlow) {
  const { step, data, api } = f;
  const existing = await step.run("read-report-progress", () =>
    f.ledger.application(data.applicationId),
  );
  if (existing.reports.length === departments.length) return;
  await step.run("begin-review", () =>
    api.perform(
      {
        applicationId: data.applicationId,
        workflowVersion: "v2",
        effectName: "journey-begin-review",
      },
      { kind: "begin_review" },
    ),
  );
  await show(f, "copies");
  await step.sendEvent(
    "dispatch-departments",
    departments.map((department) => journeyDepartment.create({ ...data, department })),
  );
  await awaitEvidence(f, "reports", (app) => app.reports.length === departments.length);
}
export async function queueJourney(f: JourneyFlow) {
  const { step, data, ledger, log, runId } = f;
  const effects = () => ledger.effectKeys(data.applicationId, "stamp");
  const prior = await step.run("read-stamp-progress", effects);
  const done = new Set(prior);
  const jobs = [
    { ...data, job: "first" as const },
    { ...data, job: "routine" as const },
    { ...data, job: "minister" as const },
    { ...data, department: "compliance" as const, job: "other" as const },
  ];
  const key = (job: JourneyInput) => `journey-${job.department}-${job.job}`;
  if (jobs.every((job) => done.has(key(job)))) return;
  await show(f, "desk");
  if (!done.has(key(data))) {
    await step.sendEvent("occupy-records-desk", journeyStamp.create(data));
    await awaitEvidence(f, "occupied-desk", () =>
      ledger.stampStarted(data.applicationId, key(data)),
    );
  }
  if (!done.has("journey-records-routine"))
    await step.sendEvent("queue-routine-paper", journeyStamp.create({ ...data, job: "routine" }));
  await show(f, "minister");
  await step.sendEvent(
    "queue-minister-and-independent-desk",
    jobs
      .slice(2)
      .filter((job) => !done.has(key(job)))
      .map((job) => journeyStamp.create(job)),
  );
  await step.run("record-queue-dispatch", () =>
    log.fact(data.applicationId, runId, "queue-dispatched"),
  );
  await awaitEvidence(f, "stamps", async () => {
    const saved = new Set(await effects());
    return jobs.every((job) => saved.has(key(job)));
  });
}
export async function registryJourney(f: JourneyFlow) {
  const { step, data, log, ledger } = f;
  await show(f, "ink");
  await step.sendEvent(
    "request-permit-burst",
    departments.map((department) => journeyPermit.create({ ...data, department })),
  );
  await awaitEvidence(
    f,
    "permits",
    async () =>
      (await ledger.effectKeys(data.applicationId, "permit")).length === departments.length,
  );
  await show(f, "inquiries");
  const burstClock = await step.run("timestamp-inquiry-burst", () => Date.now() - 5);
  await step.sendEvent(
    "send-five-inquiries",
    [1, 2, 3, 4, 5].map((sequence) =>
      journeyInquiry.create({ ...data, sequence }, { ts: burstClock + sequence }),
    ),
  );
  await awaitEvidence(f, "reply", () => log.has(data.applicationId, "inquiry-reply"));
  await show(f, "archive");
  await step.sendEvent(
    "submit-archive-together",
    departments.map((department) => journeyArchive.create({ ...data, department })),
  );
  await awaitEvidence(
    f,
    "archive",
    async () => (await ledger.archiveCount(data.applicationId)) === departments.length,
  );
}
export function journeyData(signal: V2Signal): JourneyInput {
  return { ...signal, department: "records", job: "first", sequence: 1 };
}
