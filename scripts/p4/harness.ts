import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PostgresClerks } from "../../packages/ministry/src/adapters/postgres/clerks.js";
import { PostgresMinistryStore } from "../../packages/ministry/src/adapters/postgres/store.js";
import type {
  ClerkFault,
  ClerkVariant,
  Explanation,
} from "../../packages/ministry/src/application/clerk-contracts.js";
import { P3Harness } from "../p3/harness.js";
import { reflectingFixture } from "../reflecting-fixture.js";
export type Wire = {
  target: { run_id: string; step_id?: string };
  metadata: {
    kind: string;
    op: string;
    values: { name?: string; variant?: string; value?: number };
  }[];
  status: number;
};
export class P4Harness extends P3Harness {
  clerks() {
    return new PostgresClerks(this.pool, this.services.deskSchema);
  }
  async settings(id: string, fault: ClerkFault, variant?: ClerkVariant) {
    await writeFile(
      join(this.services.logDirectory, `clerk-${id}.json`),
      JSON.stringify({ fault, variant }),
    );
  }
  async completed(fault: ClerkFault = "none", variant: ClerkVariant = "plain-v1") {
    const store = new PostgresMinistryStore(this.pool, this.services.deskSchema, {
      admission: "test-bypass",
    });
    const owner = await this.commands().createSession();
    const now = await store.transaction((tx) => tx.now());
    const app = reflectingFixture(randomUUID(), owner.sessionId, now);
    await store.transaction((tx) => tx.insertApplication(app));
    await this.settings(app.id, fault, variant);
    const result = await this.commands().perform(
      { applicationId: app.id, workflowVersion: "v2", effectName: "seed-completion" },
      { kind: "complete" },
    );
    assert.equal(result.application.status, "completed");
    return { owner, app: result.application };
  }
  async explained(id: string): Promise<Explanation> {
    return this.waitFor(
      "persisted attributed explanation",
      async () => {
        const row = (
          await this.sql(
            "SELECT id FROM @clerk_explanations WHERE application_id=$1 AND experiment_ref IS NOT NULL",
            [id],
          )
        ).rows[0];
        return row ? this.clerks().load(row.id) : undefined;
      },
      45000,
    );
  }
  async scored(id: string, n: number) {
    await this.waitFor(
      "local score acknowledgements",
      async () => {
        const row = (
          await this.sql(
            "SELECT count(*)::int AS n FROM @clerk_scores s JOIN @clerk_explanations e ON e.id=s.explanation_id WHERE e.application_id=$1 AND s.accepted_at IS NOT NULL",
            [id],
          )
        ).rows[0];
        return row.n === n ? true : undefined;
      },
      45000,
    );
  }
  async wire(): Promise<Wire[]> {
    try {
      return (await readFile(join(this.services.logDirectory, "score-wire.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Wire);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }
}
