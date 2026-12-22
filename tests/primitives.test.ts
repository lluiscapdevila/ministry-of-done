import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "@babel/parser";
import { clerkScenarios } from "../packages/ministry/src/testing/clerk-scenarios.js";
import { departmentScenarios } from "../packages/ministry/src/testing/department-scenarios.js";
import { rooms } from "../packages/ministry/src/ui/game-model.js";
import { type PrimitiveId, primitiveCatalog } from "../packages/ministry/src/ui/primitives.js";

type Ast = { type: string; [key: string]: unknown };
function nodes(value: unknown): Ast[] {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap(nodes);
  const node = value as Ast;
  return [node, ...Object.values(node).flatMap(nodes)];
}
function name(value: unknown): string {
  const node = value as Ast;
  if (node.type === "Identifier") return String(node.name);
  if (node.type === "MemberExpression") return `${name(node.object)}.${name(node.property)}`;
  return "";
}
// AST presence prevents comments/catalog strings from satisfying the board's "in code" claim.
// Native behavior remains covered by the dedicated Dev Server integration scenarios.
const expected: Record<PrimitiveId, { calls?: string[]; config?: string[]; construct?: string }> = {
  steps: { calls: ["step.run"] },
  "fail-fast": { construct: "NonRetriableError" },
  invoke: { calls: ["step.invoke"] },
  wait: { calls: ["step.waitForEvent"] },
  sleep: { calls: ["step.sleepUntil"], config: ["cancelOn"] },
  concurrency: { config: ["concurrency"] },
  throttle: { config: ["throttle"] },
  debounce: { config: ["debounce"] },
  fanout: { calls: ["step.sendEvent"] },
  priority: { config: ["priority"] },
  batch: { config: ["batchEvents"] },
  evals: { calls: ["group.experiment", "client.score.experiment"] },
};
test("all twelve visible primitives map to native executable code and runnable scenarios", () => {
  assert.deepEqual(primitiveCatalog.map((item) => item.id).sort(), Object.keys(expected).sort());
  for (const primitive of primitiveCatalog) {
    const ast = nodes(
      parse(
        readFileSync(
          new URL(`../packages/ministry/src/workflows/${primitive.source}`, import.meta.url),
          "utf8",
        ),
        { sourceType: "module", plugins: ["typescript"] },
      ),
    );
    const match = expected[primitive.id];
    for (const call of match.calls ?? [])
      assert.ok(
        ast.some((node) => node.type === "CallExpression" && name(node.callee) === call),
        `${primitive.id}: ${call}`,
      );
    for (const config of match.config ?? [])
      assert.ok(
        ast.some((node) => node.type === "ObjectProperty" && name(node.key) === config),
        `${primitive.id}: ${config}`,
      );
    if (match.construct)
      assert.ok(
        ast.some((node) => node.type === "NewExpression" && name(node.callee) === match.construct),
      );
    const isEvaluation = primitive.id === "evals";
    const scenarios = isEvaluation ? clerkScenarios : departmentScenarios;
    assert.ok(scenarios.some((scenario) => scenario.id === primitive.scenario));
    assert.equal(
      primitive.command,
      `pnpm ${isEvaluation ? "demo:clerks" : "demo"} ${primitive.scenario}`,
    );
    assert.ok(rooms.some((room) => room.id === primitive.room));
  }
});
