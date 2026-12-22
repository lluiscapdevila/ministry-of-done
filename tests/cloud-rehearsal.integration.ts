import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Dossier } from "../packages/ministry/src/ui/dossier-contracts.js";
import { compareAttribution } from "../scripts/cloud-checks.js";
import { P4Harness, type Wire } from "../scripts/p4/harness.js";
import { workflowTest } from "./workflow-test.js";

// Inspect the SDK's actual metadata requests independently of the visitor's dossier.
function localObservation(wire: Wire[], runId: string) {
  const values = wire
    .filter((row) => row.status === 200 && row.target.run_id === runId && !row.target.step_id)
    .flatMap((row) => row.metadata);
  const experiment = values.find((row) => row.kind === "inngest.experiment")?.values;
  const scores = Object.fromEntries(
    values
      .filter((row) => row.kind.startsWith("inngest.score."))
      .map((row) => [row.kind.slice("inngest.score.".length), row.values.value]),
  );
  return { experimentName: experiment?.name, runId, variant: experiment?.variant, scores };
}

workflowTest(
  "local fixture journey attributes immediate and deferred scores to one original run",
  165000,
  P4Harness,
  async (h) => {
    await h.withDeadline(Date.now() + 120000, async () => {
      const visitor = await h.visitor();
      const id = await visitor.create("ministry-journey-v1");
      const path = `/api/applications/${id}`;
      const read = async () => {
        const response = await visitor.http(`${path}/evidence`);
        assert.equal(response.status, 200);
        return (await response.json()) as Dossier;
      };
      await h.waitFor(
        "signature wait",
        async () => (await read()).journey?.signatureReady || undefined,
        85000,
      );
      await visitor.mutate(id, "signature");
      const before = await h.waitFor(
        "complete evidence",
        async () => {
          const view = await read();
          return view.journey?.observed === 12 && !view.journey.pending ? view : undefined;
        },
        45000,
      );
      const explanation = await h.explained(id);
      const response = await visitor.http(`${path}/feedback`, {
        commandId: randomUUID(),
        explanationId: explanation.id,
        rating: 4,
      });
      assert.equal(response.status, 200);
      await h.scored(id, 3);
      const after = await read();
      const observed = localObservation(await h.wire(), explanation.originalRunId);
      compareAttribution(before, after, observed);
      for (const [name, value] of Object.entries({ before, after, observed })) {
        await writeFile(join(h.services.logDirectory, `${name}.json`), JSON.stringify(value), {
          mode: 0o600,
        });
      }
      console.log("Local rehearsal evidence:", h.services.logDirectory);
    });
  },
);
