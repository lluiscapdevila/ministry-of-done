import { experiment, type GetStepTools, type InngestFunction, NonRetriableError } from "inngest";
import type { MinistryClient } from "../workflows/client.js";
import {
  batchRequested,
  probeCancelled,
  probeRequested,
  signalReceived,
} from "../workflows/events.js";
import type { ProbeStore } from "./probe-store.js";
import { type ProbeData, probeData } from "./scenarios.js";

async function awaitProbeSignature(
  step: GetStepTools<MinistryClient>,
  store: Pick<ProbeStore, "hasSignal" | "record">,
  data: ProbeData,
): Promise<"recovered" | "timedout"> {
  const id = data.scenarioId;
  let received = false;
  for (let iteration = 0; iteration < 3; iteration++) {
    received = await step.run(`read-signature-${iteration}`, () => store.hasSignal(id));
    if (received) break;
    if (data.mode === "gap" && iteration === 0) {
      await step.run("record-empty-read", () => store.record(id, "read-empty"));
      await step.sleep("inject-listener-gap", "1s");
    }
    const wake = await step.waitForEvent(`await-signature-${iteration}`, {
      event: signalReceived,
      match: "data.scenarioId",
      timeout: "1s",
    });
    await step.run(`record-wake-${iteration}`, () =>
      store.record(id, "wake-wait", { matched: wake !== null }),
    );
  }
  if (!received) received = await step.run("read-final-signature", () => store.hasSignal(id));
  if (!received) {
    await step.run("record-timeout", () => store.record(id, "timedout"));
    return "timedout";
  }
  await step.run("record-recovery", () => store.record(id, "recovered"));
  return "recovered";
}

export function createProbeFunctions(
  client: MinistryClient,
  store: ProbeStore,
): InngestFunction.Any[] {
  const consultant = client.createFunction(
    { id: "p0-consultant", retries: 2 },
    async ({ event, step }) => {
      const data = probeData.parse(event.data);
      return step.run("assess-request", async () => {
        const attempt = await store.attempt(data.scenarioId, "consultant");
        if (attempt < 3 || data.mode === "invoke-exhausted")
          throw new Error("Scripted consultancy failure");
        return "approved";
      });
    },
  );

  const probe = client.createFunction(
    {
      id: "p0-probe",
      triggers: [probeRequested],
      retries: 2,
      cancelOn: [{ event: probeCancelled, match: "data.scenarioId" }],
    },
    async ({ event, step, group }) => {
      const parsed = probeData.safeParse(event.data);
      if (!parsed.success) throw new NonRetriableError("Invalid probe request");
      const data = parsed.data;
      const id = data.scenarioId;
      if (data.mode === "permanent") {
        await step.run("record-rejection", () => store.record(id, "rejected"));
        throw new NonRetriableError("Scripted permanent rejection");
      }
      await step.run("prepare-application", () => store.record(id, "prepared"));
      if (data.mode === "memoization") {
        await step.run("retry-consultancy", async () => {
          if ((await store.attempt(id, "transient")) < 3)
            throw new Error("Scripted transient failure");
        });
      }
      if (data.mode === "invoke" || data.mode === "invoke-exhausted") {
        await step.invoke("invoke-consultancy", { function: consultant, data });
      }
      if (["wait", "gap", "timeout"].includes(data.mode)) {
        if ((await awaitProbeSignature(step, store, data)) === "timedout")
          return { outcome: "timedout" };
      }
      if (data.mode === "sleep") {
        await step.run("record-reflection", () => store.record(id, "sleep-ready"));
        await step.sleep("reflect-on-checkbox", "5s");
      }
      if (data.mode === "eval-a" || data.mode === "eval-b") {
        const chosen = await group.experiment("p0-clerk-tone", {
          variants: {
            plain: () => step.run("write-plain-explanation", () => "Permission to tick granted."),
            formal: () =>
              step.run(
                "write-formal-explanation",
                () => "The authorized completion instrument may now be applied.",
              ),
          },
          select: experiment.fixed(data.mode === "eval-a" ? "plain" : "formal"),
        });
        await step.score("score-explanation-length", {
          name: "fits-on-form",
          value: chosen.result.length < 100,
        });
        await step.run("record-explanation", () => store.record(id, "explanation", chosen));
      }
      await step.run("record-completion", () => store.record(id, "completed"));
      return { outcome: "completed", scenarioId: id };
    },
  );

  const archive = client.createFunction(
    {
      id: "p0-archive",
      triggers: [batchRequested],
      batchEvents: { maxSize: 2, timeout: "2s", key: "event.data.scenarioId" },
    },
    async ({ events, step }) =>
      step.run("archive-reports", async () => {
        const id = events[0]?.data.scenarioId;
        if (!id) throw new NonRetriableError("Empty archive");
        await store.record(
          id,
          "batch",
          events.map((event) => event.data.report),
        );
        return { size: events.length };
      }),
  );

  // Configuration compatibility probe; scheduling behavior is a P3 gate.
  const stamp = client.createFunction(
    {
      id: "p0-stamp",
      triggers: [{ event: "ministry/p0.stamp" }],
      concurrency: { limit: 1, key: "event.data.scenarioId" },
      priority: { run: "event.data.minister == true ? 120 : 0" },
      throttle: { limit: 1, period: "1s", burst: 1 },
    },
    async ({ step }) => step.run("stamp-report", () => "stamped"),
  );
  return [probe, consultant, archive, stamp];
}
