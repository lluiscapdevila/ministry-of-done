import assert from "node:assert/strict";
import test from "node:test";
import type { DeskSnapshot } from "../packages/ministry/src/ui/contracts.js";
import {
  fileRoom,
  gameCounters,
  handoff,
  roomActivity,
  stations,
} from "../packages/ministry/src/ui/game-model.js";

const snapshot: DeskSnapshot = {
  id: "file-1",
  status: "reviewing",
  version: 3,
  requiredDepartments: ["records", "compliance", "legal"],
  reports: [{ department: "legal", approved: false }],
  signatureRecorded: false,
  overallDueAt: 10000,
  signatureDueAt: null,
  reflectionDueAt: null,
};
test("game counts approvals, never just reports or terminal states, as success", () => {
  assert.equal(gameCounters(snapshot).reports, 0);
  for (const status of [
    "reviewing",
    "awaiting_signature",
    "reflecting",
    "rejected",
    "failed",
    "expired",
    "withdrawn",
  ])
    assert.equal(gameCounters({ ...snapshot, status }).outcome, "0 / 1");
  assert.equal(gameCounters({ ...snapshot, status: "completed" }).outcome, "1 / 1");
  assert.equal(roomActivity("approval", snapshot), "No signature recorded");
  assert.equal(gameCounters({ ...snapshot, requiredDepartments: ["legal"] }).requiredReports, 1);
});
test("game projects saved state and resets without an application", () => {
  for (const [status, room] of Object.entries({
    queued: "intake",
    reviewing: "review",
    awaiting_signature: "approval",
    reflecting: "approval",
    completed: "clerks",
    withdrawn: "registry",
    expired: "registry",
    rejected: "review",
    failed: "review",
  }))
    assert.equal(fileRoom({ ...snapshot, status }), room);
  assert.equal(fileRoom(), "intake");
  assert.equal(fileRoom(snapshot, "copies"), "intake");
  assert.equal(fileRoom(snapshot, "consultant-1"), "review");
  assert.equal(fileRoom({ ...snapshot, status: "completed" }, "copies"), "clerks");
  assert.deepEqual(gameCounters(), {
    reports: 0,
    requiredReports: 3,
    receipts: 0,
    outcome: "0 / 1",
  });
  assert.equal(roomActivity("clerks"), "Office ready");
  assert.equal(roomActivity("queue", snapshot), "Reading saved evidence…");
});

test("one folder changes hands in the corridor on each successive department change", () => {
  const route = ["intake", "review", "queue", "registry", "approval", "clerks"] as const;
  for (const [index, from] of route.entries()) {
    const to = route[index + 1];
    if (!to) break;
    const trip = handoff(from, to, stations[from], stations[to]);
    assert.ok(trip);
    const middle = (stations[from].door + stations[to].door) / 2;
    const sender = trip.sender.find((stop) => stop.offset === 0.24);
    const receiver = trip.receiver.find((stop) => stop.offset === 0.24);
    assert.ok(sender && receiver);
    assert.equal(Math.abs(receiver.x - sender.x), 80);
    assert.deepEqual(
      trip.folder.find((stop) => stop.offset === 0.5),
      { x: middle, y: 272, offset: 0.5 },
    );
    assert.equal(trip.folder[0]?.y, stations[from].y - 20);
    assert.equal(trip.folder.at(-1)?.y, stations[to].y - 20);
  }
  assert.equal(handoff("intake", "registry", stations.intake, stations.registry), undefined);
});
