import assert from "node:assert/strict";
import { test } from "node:test";
import type { DeskSnapshot } from "../packages/ministry/src/ui/contracts.js";
import { paperFor, terminalStatus } from "../packages/ministry/src/ui/paper-model.js";

function snapshot(status: string): DeskSnapshot {
  return {
    id: "file",
    status,
    version: 1,
    requiredDepartments: [],
    reports: [],
    signatureRecorded: false,
    overallDueAt: 100,
    signatureDueAt: null,
    reflectionDueAt: null,
  };
}

test("paper exposes only the action belonging to saved application state", () => {
  assert.equal(paperFor().primary, "request");
  assert.equal(paperFor(snapshot("awaiting_signature")).primary, "sign");
  assert.equal(paperFor(snapshot("completed")).primary, "collect");
  for (const status of ["queued", "reviewing", "reflecting", "unknown"])
    assert.equal(paperFor(snapshot(status)).primary, null, status);
});

test("closed unsuccessful files can restart without showing completion", () => {
  for (const status of ["withdrawn", "rejected", "expired", "failed"]) {
    assert.equal(paperFor(snapshot(status)).stage, "closed", status);
    assert.equal(paperFor(snapshot(status)).primary, "request", status);
    assert.equal(terminalStatus(status), true, status);
  }
  assert.equal(terminalStatus("completed"), true);
  for (const status of [undefined, "queued", "awaiting_signature", "reflecting", "unknown"])
    assert.equal(terminalStatus(status), false, status);
});
