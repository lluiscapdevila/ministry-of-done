import { date, element, list, node, text } from "./dom.js";
import type { Dossier } from "./dossier-contracts.js";
import { distinctRuns, progress, proofState, signatureAvailable } from "./journey-model.js";
import { type PrimitiveId, primitiveCatalog } from "./primitives.js";

export function primitiveEvidence(view: Dossier) {
  const f = view.facts;
  const observations: Record<PrimitiveId, string> = {
    steps: `${f.receipts} audit receipts stored`,
    "fail-fast": `Application outcome: ${view.application.status}`,
    invoke: `${f.consultantAttempts} consultant attempts; ${f.consultantFailures} failed or abandoned`,
    wait: `${f.reportWaits} recorded report-wait observations`,
    sleep: view.application.signatureRecorded ? "Visitor signature stored" : "No signature stored",
    concurrency: `${f.stamps} stamp effects recorded`,
    throttle: `${f.permits} permit effects recorded`,
    debounce: `${f.inquiries} inquiries; ${f.replies} recorded replies`,
    fanout: `${f.reports} department reports stored`,
    priority: `${f.stamps} stamp effects recorded`,
    batch: `${f.archived} reports archived; ${f.batches} batches; largest input ${f.largestBatch}`,
    evals: view.clerk
      ? `${view.clerk.acceptedScores} score acknowledgements; fixture mode`
      : "No clerk evidence yet",
  };
  return primitiveCatalog.map((primitive) => {
    const proof = view.journey?.proofs.find((p) => p.id === primitive.id);
    return {
      ...primitive,
      state: proofState(view, primitive.id),
      command: view.journey ? "pnpm demo:journey" : primitive.command,
      observation: proof?.summary ?? observations[primitive.id],
      proof,
    };
  });
}
const labels: Record<string, string> = {
  requested: "Application filed",
  review_started: "Review opened",
  report_recorded: "Department report recorded",
  signature_requested: "Approval requested",
  signed: "Visitor approval signed",
  withdrawn: "Application withdrawn",
  completed: "Completion recorded",
  expired: "Application expired",
  rejected: "Application rejected",
  failed: "Processing stopped",
  recovery_requested: "Recovery requested",
  inquiry_requested: "Update requested",
  feedback_recorded: "Clarity feedback recorded",
  feedback_replayed: "Existing feedback confirmed",
  command_rejected: "Command outcome recorded",
};
export function renderEvidence(view: Dossier | undefined) {
  element("evidence-section").hidden = !view;
  element("timeline-section").hidden = !view;
  if (!view) {
    for (const id of ["timeline-summary", "delivery-status", "evidence-file"]) text(id, "");
    for (const id of ["timeline", "primitives"]) list(id, "empty", () => []);
    return;
  }
  text(
    "timeline-summary",
    view.timeline.truncated
      ? `Latest ${view.timeline.entries.length} of ${view.timeline.total} receipts. Earlier history is omitted from this view.`
      : `${view.timeline.total} saved receipts · oldest first`,
  );
  list("timeline", JSON.stringify(view.timeline), () =>
    view.timeline.entries.map((entry) => {
      const item = node("li", "", "timeline-entry");
      const heading = node("strong", labels[entry.kind] ?? "Action recorded");
      const detail = node(
        "span",
        `${entry.outcome.replaceAll("_", " ")} · revision ${entry.version}`,
        "fine",
      );
      const time = document.createElement("time");
      time.dateTime = new Date(entry.at).toISOString();
      time.textContent = date(entry.at);
      item.append(heading, detail, time);
      return item;
    }),
  );
  text(
    "delivery-status",
    view.facts.blockedDeliveries
      ? `${view.facts.blockedDeliveries} notifications need operator attention. Saved decisions remain authoritative.`
      : `${view.facts.pendingDeliveries} pending notifications. Publication can lag behind a saved decision.`,
  );
  text(
    "evidence-file",
    `Evidence for file ${view.application.id} · ${view.scenario} scenario · workflow ${view.workflowVersion} · fixture mode${view.journey?.truncated ? " · Evidence limit reached; badges withheld" : ""}`,
  );
  const primitives = primitiveEvidence(view);
  list("primitives", JSON.stringify(primitives), () =>
    primitives.map((primitive) => {
      const item = node("li", "", "primitive");
      item.dataset.primitive = primitive.id;
      item.dataset.exercised = String(primitive.state === "Exercised");
      item.append(
        node("h3", primitive.name),
        node(
          "span",
          primitive.state === "Exercised" ? "Exercised in this file" : primitive.state,
          "chip",
        ),
        node("p", primitive.observation),
        node("p", primitive.limit, "fine"),
      );
      if (primitive.proof?.runs.length)
        item.append(node("p", `Native runs: ${primitive.proof.runs.join(", ")}`, "fine"));
      const scenario = node("code", primitive.command);
      item.append(node("p", "Verify separately with:", "fine"), scenario);
      return item;
    }),
  );
  return primitives;
}

function hint(view?: Dossier) {
  if (!view?.journey) return "Explore the full workflow";
  if (view.application.status === "awaiting_signature" && signatureAvailable(view))
    return "See the signature wait";
  if (view.application.status === "completed") return "Inspect the receipts";
  return "Trace this file end to end";
}

// The lamps have fixed catalog positions. A late receipt can fill a gap out of order.
export function workflowPanel(cards: ReadonlyMap<PrimitiveId, HTMLButtonElement>) {
  const button = element("workflow-button");
  const lights = primitiveCatalog.map(({ id }) => {
    const light = node("i", "");
    light.dataset.light = id;
    element("proof-lights").append(light);
    const card = cards.get(id);
    const label = card?.querySelector(".implemented");
    if (!card || !label) throw new Error("Missing primitive card");
    return { id, light, card, label };
  });
  let previousFile: string | undefined;
  return (view?: Dossier) => {
    const tally = progress(view);
    const animate = !!view && view.application.id === previousFile && !document.hidden;
    previousFile = view?.application.id;
    text("workflow-hint", hint(view));
    text("proof-progress", tally.label);
    element("proof-progress").classList.toggle("complete", tally.complete);
    if (tally.complete !== button.classList.contains("complete")) {
      button.classList.toggle("complete", tally.complete);
      button.classList.toggle("new-proof", animate && tally.complete);
    }
    text("workflow-runs", distinctRuns(view));
    text("mechanism-count", tally.count);
    text(
      "mechanism-label",
      view?.journey ? "exercised in this file" : "primitives in this workflow",
    );
    for (const { id, card, label, light } of lights) {
      const state = proofState(view, id);
      if (card.dataset.proof === state) continue;
      card.dataset.proof = state;
      label.textContent = state;
      light.dataset.proof = state;
      light.classList.toggle("new-proof", animate && state === "Exercised");
    }
  };
}
