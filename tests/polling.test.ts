import assert from "node:assert/strict";
import { test } from "node:test";
import type { Dossier } from "../packages/ministry/src/ui/dossier-contracts.js";
import { fileRoom, handoffDialogue, roomActivity } from "../packages/ministry/src/ui/game-model.js";
import {
  distinctRuns,
  journeyBeat,
  progress,
  proofState,
  signatureAvailable,
  tickCost,
} from "../packages/ministry/src/ui/journey-model.js";
import { pollInterval } from "../packages/ministry/src/ui/polling.js";
import { primitiveCatalog, workflowStages } from "../packages/ministry/src/ui/primitives.js";

test("the five desk stages cover each catalog primitive exactly once", () => {
  assert.deepEqual(
    workflowStages.map((s) => s.label),
    ["Apply", "Review", "Sign", "Reflect", "Done"],
  );
  assert.deepEqual(
    workflowStages.flatMap((s) => s.ids).sort(),
    primitiveCatalog.map((p) => p.id).sort(),
  );
});

function completed(): Dossier {
  return {
    schemaVersion: 1,
    application: {
      id: "file",
      status: "completed",
      version: 5,
      requiredDepartments: [],
      reports: [],
      signatureRecorded: true,
      overallDueAt: 100,
      signatureDueAt: null,
      reflectionDueAt: null,
    },
    scenario: "standard",
    workflowVersion: "v2",
    capturedAt: 100,
    timeline: { entries: [], total: 0, truncated: false },
    departments: [],
    facts: {
      receipts: 0,
      reports: 0,
      stamps: 0,
      permits: 0,
      consultantAttempts: 0,
      consultantFailures: 0,
      inquiries: 0,
      replies: 0,
      archived: 0,
      batches: 0,
      largestBatch: 0,
      reportWaits: 0,
      pendingDeliveries: 0,
      blockedDeliveries: 0,
    },
    clerk: {
      id: "clerk",
      status: "ready",
      variant: "plain-v1",
      mode: "fixture",
      text: "Done",
      failure: null,
      attributed: true,
      attributionFailed: false,
      failedScores: 0,
      rating: null,
      acceptedScores: 2,
    },
    certificate: null,
    certificateUnavailable: false,
  };
}

test("active work stays responsive; settled files retain a slow reconciliation read", () => {
  assert.equal(pollInterval(undefined), 500);
  for (const status of ["reviewing", "awaiting_signature", "reflecting"]) {
    const view = completed();
    view.application.status = status;
    assert.equal(pollInterval(view), 500);
  }
  for (const status of ["completed", "withdrawn", "rejected", "expired", "failed"]) {
    const view = completed();
    view.application.status = status;
    assert.equal(pollInterval(view), 10000);
  }
});

test("completion waits for delivery, certificate, clerk attribution and expected scores", () => {
  const view = completed();
  view.facts.pendingDeliveries = 1;
  assert.equal(pollInterval(view), 500);
  view.facts.pendingDeliveries = 0;
  view.certificateUnavailable = true;
  assert.equal(pollInterval(view), 500);
  view.certificateUnavailable = false;
  const clerk = view.clerk;
  assert.ok(clerk);
  view.clerk = null;
  assert.equal(pollInterval(view), 500);
  view.clerk = { ...clerk, status: "pending" };
  assert.equal(pollInterval(view), 500);
  view.clerk = { ...clerk, attributed: false };
  assert.equal(pollInterval(view), 500);
  view.clerk = { ...clerk, acceptedScores: 1 };
  assert.equal(pollInterval(view), 500);
  view.clerk = { ...clerk, rating: 5 };
  assert.equal(pollInterval(view), 500);
  view.clerk.acceptedScores = 3;
  assert.equal(pollInterval(view), 10000);
});

test("legacy and exhausted diagnostic work do not poll at the active rate forever", () => {
  const view = completed();
  const clerk = view.clerk;
  assert.ok(clerk);
  view.workflowVersion = "v1";
  view.clerk = null;
  assert.equal(pollInterval(view), 10000);
  view.workflowVersion = "v2";
  view.clerk = { ...clerk, attributed: false, attributionFailed: true };
  assert.equal(pollInterval(view), 10000);
  view.clerk = { ...clerk, acceptedScores: 1, failedScores: 1 };
  view.facts.blockedDeliveries = 1;
  view.facts.inquiries = 5; // Debounce legitimately produces fewer replies than inquiries.
  view.facts.replies = 1;
  assert.equal(pollInterval(view), 10000);
});

test("failed clerks only wait for the scores their outcome actually emits", () => {
  const view = completed();
  assert.ok(view.clerk);
  view.clerk.status = "failed";
  view.clerk.acceptedScores = 0;
  view.clerk.failure = "provider_unavailable";
  assert.equal(pollInterval(view), 10000);
  view.clerk.failure = "invalid_output";
  assert.equal(pollInterval(view), 500);
  view.clerk.acceptedScores = 1;
  assert.equal(pollInterval(view), 10000);
});

test("unavailable reads back off to a bounded delay; success resumes the state policy", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 1000].map((n) => pollInterval(undefined, n)),
    [1000, 2000, 4000, 8000, 15000, 15000, 15000],
  );
  assert.equal(pollInterval(undefined, 0), 500);
  assert.equal(pollInterval(completed(), 0), 10000);
});

test("journey signature waits for readiness; settled completion does not pretend missing evidence is running", () => {
  const view = completed();
  assert.equal(signatureAvailable(undefined), false);
  assert.equal(signatureAvailable(view), true);
  view.scenario = "ministry-journey-v1";
  view.journey = {
    paperwork: null,
    queue: null,
    version: 1,
    scene: "evaluation",
    signatureReady: false,
    observed: 9,
    automaticReplies: 0,
    proofs: [],
    truncated: false,
    pending: true,
  };
  assert.equal(signatureAvailable(view), false);
  view.journey.signatureReady = true;
  assert.equal(signatureAvailable(view), true);
  assert.ok(view.clerk);
  view.clerk.acceptedObjectiveScores = 2;
  assert.equal(journeyBeat(view)?.visual, "done");
  view.journey.scene = "archive";
  view.journey.truncated = true;
  assert.equal(journeyBeat(view)?.visual, "done");
  view.clerk.status = "failed";
  view.clerk.text = null;
  assert.equal(journeyBeat(view)?.visual, "done");
  view.application.status = "withdrawn";
  assert.equal(journeyBeat(view), null);
});
test("incomplete journey evidence has a bounded fast finalization window", () => {
  const view = completed();
  view.journey = {
    paperwork: null,
    queue: null,
    version: 1,
    scene: "evaluation",
    signatureReady: true,
    observed: 11,
    automaticReplies: 0,
    proofs: [],
    truncated: false,
    pending: true,
  };
  view.certificate = {
    id: "receipt",
    applicationId: "file",
    completedAt: 0,
    version: 1,
    workflowVersion: "v2",
    policyVersion: "v1",
    departments: [],
    signedAt: 0,
    mode: "fixture",
  };
  view.capturedAt = 29000;
  assert.match(progress(view).label, /Finalizing/);
  assert.equal(proofState(view, "wait"), "Pending");
  assert.equal(pollInterval(view), 500);
  view.capturedAt = 30000;
  assert.doesNotMatch(progress(view).label, /Finalizing/);
  assert.equal(proofState(view, "wait"), "Unavailable");
  assert.equal(pollInterval(view), 10000);
});

test("the scene describes active work while outcomes and badges require evidence", () => {
  const view = completed();
  assert.equal(proofState(view, "priority"), "In code");
  view.scenario = "ministry-journey-v1";
  view.application.status = "reviewing";
  view.journey = {
    paperwork: null,
    queue: null,
    version: 1,
    scene: "minister",
    signatureReady: false,
    observed: 0,
    proofs: [],
    automaticReplies: 0,
    truncated: false,
    pending: true,
  };
  const room = () => fileRoom(view.application, view.journey?.scene);
  const visual = () => journeyBeat(view)?.visual;
  assert.equal(room(), "queue");
  assert.equal(visual(), "queue");
  view.journey.scene = "inquiries";
  assert.equal(room(), "registry");
  assert.equal(visual(), "asking");
  view.journey.automaticReplies = 1;
  view.journey.proofs.push({ id: "debounce", exercised: true, summary: "", runs: ["reply"] });
  assert.equal(visual(), "inquiries");
  assert.equal(proofState(view, "debounce"), "Exercised");
  assert.deepEqual(progress(view), { count: "1 / 12", label: "1/12 exercised", complete: false });
  assert.match(
    roomActivity("registry", view.application, view),
    /1 automatic reply · 0 visitor inquiries · 0 visitor replies/,
  );
  view.journey.scene = "archive";
  assert.equal(visual(), "filing");
  view.facts.archived = 3;
  assert.equal(visual(), "archive");
  assert.equal(proofState(view, "batch"), "Pending");
  assert.equal(distinctRuns(view), "1");
  view.journey.truncated = true;
  view.journey.automaticReplies = null;
  assert.match(roomActivity("registry", view.application, view), /Automatic replies unavailable/);
  assert.equal(proofState(view, "batch"), "Unavailable");
  assert.equal(distinctRuns(view), "—");
  assert.deepEqual(progress(view), { count: "—", label: "Evidence incomplete", complete: false });
  view.journey.truncated = false;
  view.application.status = "withdrawn";
  assert.equal(proofState(view, "batch"), "Unavailable");
});

test("paper waits for consultant and cancellation receipts and never hides completion", () => {
  const view = completed();
  view.scenario = "ministry-journey-v1";
  view.application.status = "reviewing";
  view.journey = {
    version: 1,
    queue: null,
    signatureReady: false,
    paperwork: { registered: true, dispatched: true, inquiriesSent: false, notice: "ready" },
    automaticReplies: 0,
    scene: "consultant-back",
    observed: 0,
    proofs: [],
    pending: true,
    truncated: false,
  };
  const beat = () => journeyBeat(view);
  assert.equal(beat()?.visual, "consultant");
  view.journey.proofs.push({ id: "invoke", runs: ["child"], summary: "", exercised: true });
  assert.equal(beat()?.visual, "consultant-ok");
  view.application.status = "reflecting";
  view.journey.scene = "cancel";
  assert.equal(beat()?.quote, "Signature recorded.");
  assert.ok(view.journey.paperwork);
  view.journey.paperwork.notice = "cancelled";
  assert.equal(beat()?.visual, "cancel");
  view.application.status = "completed";
  assert.notEqual(beat()?.visual, "cancel");
  view.journey.scene = "reflection";
  view.capturedAt = 100;
  assert.equal(beat()?.visual, "done");
  view.journey.scene = "done";
  assert.equal(beat()?.visual, "duplicate-pending");
  view.journey.scene = "redundancy";
  assert.equal(beat()?.visual, "done");
  view.journey.proofs.push({ id: "fail-fast", runs: ["child"], summary: "", exercised: true });
  assert.equal(beat()?.visual, "redundancy");
  assert.match(beat()?.quote ?? "", /1987/);
  view.journey.truncated = true;
  assert.equal(beat()?.visual, "done");
  view.journey.truncated = false;
  view.journey.scene = "evaluation";
  assert.ok(view.clerk);
  view.clerk.status = "failed";
  view.clerk.text = null;
  assert.match(beat()?.quote ?? "", /Done/);
});

test("clerk punchlines follow the observed order and verified outcomes", () => {
  const view = completed();
  view.journey = {
    version: 1,
    scene: "archive",
    signatureReady: false,
    observed: 2,
    paperwork: null,
    automaticReplies: 1,
    pending: true,
    truncated: false,
    queue: {
      first: "stamped",
      routine: "stamped",
      minister: "stamped",
      other: "stamped",
      lead: "routine",
    },
    proofs: [
      { id: "invoke", runs: ["child"], summary: "", exercised: true },
      { id: "debounce", runs: ["reply"], summary: "", exercised: true },
    ],
  };
  assert.equal(handoffDialogue("queue", view)[0], "Third try worked!");
  assert.equal(handoffDialogue("registry", view)[0], "A2 went first.");
  assert.equal(handoffDialogue("approval", view)[0], "Five inquiries.");
  view.journey.truncated = true;
  view.journey.queue = null;
  for (const room of ["queue", "registry", "approval"] as const) {
    assert.deepEqual(handoffDialogue(room, view), handoffDialogue(room));
  }
});

test("the cost of a tick uses saved facts, omits missing time and never estimates from a poll", () => {
  const view = completed();
  assert.equal(tickCost(view), "");
  view.certificate = {
    id: "receipt",
    applicationId: "file",
    completedAt: 4300,
    version: 5,
    workflowVersion: "v2",
    policyVersion: "v1",
    departments: [],
    signedAt: 1000,
    mode: "fixture",
  };
  view.facts.reports = 3;
  view.facts.consultantAttempts = 1;
  view.facts.stamps = 4;
  const cost = "3 reports · 1 consultant call · 4 stamps";
  assert.equal(tickCost(view), cost);
  view.timeline.entries.push({
    id: "start",
    kind: "requested",
    at: 500,
    outcome: "accepted",
    version: 1,
    fromStatus: null,
    toStatus: "queued",
  });
  assert.equal(tickCost(view), `${cost} · 3.8s`);
  view.capturedAt += 99999;
  assert.equal(tickCost(view), `${cost} · 3.8s`);
  view.application.status = "withdrawn";
  assert.equal(tickCost(view), "");
});
