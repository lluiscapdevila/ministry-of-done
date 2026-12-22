import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { parsePending } from "../packages/ministry/src/ui/pending.js";

test("saved retry retains exact command identity for allowed commands", () => {
  const commandId = randomUUID(),
    id = randomUUID();
  for (const value of [
    { path: "/api/applications", body: { commandId, scenario: "standard" } },
    ...["signature", "withdrawal", "inquiries"].map((action) => ({
      path: `/api/applications/${id}/${action}`,
      body: { commandId },
    })),
    {
      path: `/api/applications/${id}/feedback`,
      body: { commandId, explanationId: randomUUID(), rating: 5 },
    },
  ])
    assert.deepEqual(parsePending(JSON.stringify(value)), value);
});
test("saved retry rejects malformed, foreign, internal and expanded commands before fetch", () => {
  const commandId = randomUUID(),
    id = randomUUID();
  for (const value of [
    null,
    [],
    {},
    { path: "https://example.com", body: { commandId } },
    { path: "/api/inngest", body: { commandId } },
    { path: `/api/applications/${id}/signature`, body: { commandId, runId: "forged" } },
    { path: "/api/applications", body: { commandId, scenario: "private-fault" } },
    { path: `/api/applications/${id}/feedback`, body: { commandId, explanationId: id, rating: 6 } },
    { path: `/api/applications/${id}/signature`, body: { commandId: "wrong" } },
  ])
    assert.equal(parsePending(JSON.stringify(value)), undefined);
  assert.equal(parsePending("{broken"), undefined);
});
