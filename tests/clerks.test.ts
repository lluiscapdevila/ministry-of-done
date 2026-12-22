import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fixtureClerk,
  prompts,
  validateClerkOutput,
} from "../packages/ministry/src/adapters/clerks/fixture.js";
import { clerkVariants } from "../packages/ministry/src/application/clerk-contracts.js";

test("clerk output is bounded text only; extra authority fields and invalid shapes are rejected", () => {
  for (const value of [
    null,
    [],
    "completed",
    {},
    { text: "" },
    { text: " ", approved: true },
    { text: "ok", approved: true },
    { text: "x".repeat(601) },
    { text: 42 },
  ])
    assert.equal(validateClerkOutput(value), null);
  assert.deepEqual(validateClerkOutput({ text: " Completed " }), { text: "Completed" });
  assert.deepEqual(validateClerkOutput({ text: "<img src=x onerror=alert(1)>" }), {
    text: "<img src=x onerror=alert(1)>",
  });
});
test("both versioned fixture prompts return explanations with no decision capability", async () => {
  for (const variant of clerkVariants) {
    assert.equal(prompts[variant].version, variant);
    const output = await fixtureClerk(async () => "none").explain(
      {
        explanationId: "test",
        variant,
        facts: {
          status: "completed",
          departments: ["records", "legal", "compliance"],
          reportCount: 3,
        },
        attempt: 1,
      },
      new AbortController().signal,
    );
    assert.ok(validateClerkOutput(output));
  }
});
