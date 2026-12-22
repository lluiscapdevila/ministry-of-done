import { NonRetriableError, experiment as strategies } from "inngest";
import { z } from "zod";
import type { PostgresClerks } from "../adapters/postgres/clerks.js";
import type { ClerkFault, ClerkVariant } from "../application/clerk-contracts.js";
import type { ClerkService } from "../application/clerks.js";
import { v2SignalSchema } from "./contracts.js";
import type { createDeskClient } from "./desk-client.js";
import {
  applicationCompletedV2,
  clerkScoreClarity,
  clerkScoreConcise,
  clerkScoreSchema as schemaScoreEvent,
} from "./events.js";
import type { journeyObserver } from "./journey-observer.js";

export const clerkScoreSchema = z.strictObject({
  applicationId: z.string().uuid(),
  scoreId: z.string().uuid(),
});
export type ClerkHooks = {
  settings(applicationId: string): Promise<{ fault: ClerkFault; variant?: ClerkVariant }>;
  beforeAttribution(applicationId: string): Promise<void>;
  afterGeneration(applicationId: string): Promise<void>;
  afterScore(applicationId: string): Promise<void>;
};
export const noClerkHooks: ClerkHooks = {
  settings: async () => ({ fault: "none" }),
  beforeAttribution: async () => {},
  afterGeneration: async () => {},
  afterScore: async () => {},
};
export function createClerkFunctions(
  client: ReturnType<typeof createDeskClient>,
  store: PostgresClerks,
  service: ClerkService,
  hooks: ClerkHooks = noClerkHooks,
  observer?: ReturnType<typeof journeyObserver>,
) {
  const explain = client.createFunction(
    {
      id: "clerk-explanation-v1",
      middleware: observer ? [observer] : [],
      triggers: [applicationCompletedV2],
      retries: 2,
      onFailure: async ({ event, step }) => {
        const parsed = v2SignalSchema.safeParse(event.data.event.data);
        if (!parsed.success) return;
        await step.run("record-clerk-failure", () =>
          store.workflowFailed(parsed.data.applicationId, event.data.run_id),
        );
      },
    },
    async ({ event, step, group, runId }) => {
      const parsed = v2SignalSchema.safeParse(event.data);
      if (!parsed.success) throw new NonRetriableError("Invalid completion event");
      const explanation = await step.run("prepare-clerk", async () => {
        const settings = await hooks.settings(parsed.data.applicationId);
        return store.prepare(parsed.data.applicationId, runId, settings.fault, settings.variant);
      });
      // A redelivery under a new run must not steal the persisted experiment attribution.
      if (explanation.originalRunId !== runId)
        return { duplicate: true, explanationId: explanation.id };
      const generate = () =>
        step.run("generate-explanation", async () => {
          const result = await service.generate(explanation);
          if (result.state === "busy") throw new Error("Clerk call still leased");
          await hooks.afterGeneration(explanation.applicationId);
          return { status: result.explanation.status };
        });
      const experiment = await group.experiment("clerk-v1", {
        variants: { "plain-v1": generate, "formal-v1": generate },
        select: strategies.fixed(explanation.variant),
      });
      await step.run("record-experiment", async () => {
        await hooks.beforeAttribution(explanation.applicationId);
        return store.attribute(explanation.id, runId, experiment.experimentRef);
      });
      return experiment.result;
    },
  );
  const score = client.createFunction(
    {
      id: "clerk-score-v1",
      middleware: observer ? [observer] : [],
      triggers: [schemaScoreEvent, clerkScoreConcise, clerkScoreClarity],
      retries: 2,
      onFailure: async ({ event, step }) => {
        const parsed = clerkScoreSchema.safeParse(event.data.event.data);
        if (!parsed.success) return;
        await step.run("record-score-failure", () =>
          store.scoreFailed(parsed.data.scoreId, parsed.data.applicationId),
        );
      },
    },
    async ({ event, step }) => {
      const parsed = clerkScoreSchema.safeParse(event.data);
      if (!parsed.success) throw new NonRetriableError("Invalid score event");
      return step.run("publish-clerk-score", async () => {
        const target = await store.score(parsed.data.scoreId, parsed.data.applicationId);
        if (target.acceptedAt) return { accepted: true };
        // Explicit original run: this scorer's own run is never the experiment target.
        await client.score.experiment({
          name: target.metric,
          value: target.value,
          runId: target.runId,
          experiment: target.experiment,
        });
        await hooks.afterScore(parsed.data.applicationId);
        await store.acknowledge(target.id);
        return { accepted: true };
      });
    },
  );
  return [explain, score];
}
