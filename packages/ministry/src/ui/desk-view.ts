import type { DeskSnapshot } from "./contracts.js";
import { date, element, list, node, text } from "./dom.js";
import type { Dossier } from "./dossier-contracts.js";
import { renderEvidence } from "./evidence.js";
import { journeyBeat, tickCost } from "./journey-model.js";
import { renderJourneyBeat } from "./journey-view.js";
import { paperFor } from "./paper-model.js";
import { workflowStages } from "./primitives.js";

for (const [index, stage] of workflowStages.entries()) {
  const item = node("li", `${String(index + 1).padStart(2, "0")} `);
  item.append(node("span", stage.label));
  element("journey").append(item);
  element("paper-journey").append(node("li", stage.label));
}
const stageByStatus: Record<string, number> = {
  queued: 1,
  reviewing: 1,
  awaiting_signature: 2,
  reflecting: 3,
  completed: 4,
};
export function renderDesk(snapshot: DeskSnapshot | undefined, dossier: Dossier | undefined) {
  element<HTMLInputElement>("done").checked = snapshot?.status === "completed";
  text(
    "status",
    snapshot ? snapshot.status.replaceAll("_", " ") : "Ready for an entirely unnecessary process.",
  );
  text(
    "application-id",
    snapshot
      ? `File ${snapshot.id} · revision ${snapshot.version}`
      : "A new file will be opened in your private visitor session.",
  );
  const paper = paperFor(snapshot);
  element("application-paper").dataset.stage = paper.stage;
  const beat = journeyBeat(dossier);
  const queue = beat?.visual === "queue";
  text("step-heading", queue ? "The stamp queue." : paper.heading);
  text("guidance", queue ? "Four stamps. Two desks. One checkbox." : paper.guidance);
  const signing = paper.stage === "signature" || paper.stage === "reflection";
  element("goal").hidden = signing;
  element("paper-stamps").hidden = !signing;
  element("signature-block").hidden = !signing;
  text("signature-line", snapshot?.signatureRecorded ? "Signed" : "");
  element("completion-record").hidden = paper.stage !== "completion";
  text(
    "paper-footnote",
    paper.stage === "completion" ? "Worth keeping, apparently" : "Please do not fold",
  );
  renderJourney(snapshot);
  renderReports(snapshot, dossier);
  renderDeadline(snapshot, dossier);
  renderCertificate(dossier);
  renderEvidence(dossier);
  renderJourneyBeat(dossier, !!snapshot, beat);
}
function renderJourney(snapshot: DeskSnapshot | undefined) {
  const current = snapshot ? stageByStatus[snapshot.status] : 0;
  element("paper-journey").hidden = current === undefined;
  for (const id of ["journey", "paper-journey", "workflow-route"])
    for (const [index, item] of Array.from(element(id).children).entries()) {
      item.classList.toggle("reached", current !== undefined && index < current);
      item.classList.toggle("current", index === current);
      if (index === current) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    }
}
function renderReports(snapshot: DeskSnapshot | undefined, dossier: Dossier | undefined) {
  const departments = snapshot?.requiredDepartments ?? ["records", "compliance", "legal"];
  list("paper-stamps", JSON.stringify([departments, snapshot?.reports]), () =>
    departments.map((department) => {
      const report = snapshot?.reports.find((row) => row.department === department);
      const stamp = node("li", department, report?.approved ? "approved" : "");
      stamp.append(node("small", report ? (report.approved ? "Approved" : "Declined") : "Waiting"));
      return stamp;
    }),
  );
  list(
    "reports",
    JSON.stringify([snapshot?.reports, dossier?.departments, dossier?.scenario]),
    () =>
      departments.map((department) => {
        const report = snapshot?.reports.find((row) => row.department === department),
          proof = dossier?.departments.find((row) => row.id === department);
        const item = node("li", "", "department");
        item.dataset.department = department;
        const state = report ? (report.approved ? "Recorded" : "Declined") : "Waiting";
        item.append(
          node("h3", department),
          node(
            "span",
            state,
            `department-seal ${report ? (report.approved ? "approved" : "declined") : "waiting"}`,
          ),
        );
        item.append(
          node(
            "p",
            dossier?.journey
              ? proof?.reportedAt != null
                ? `Reported ${date(proof.reportedAt)}`
                : "Awaiting report"
              : proof?.stampedAt
                ? `Stamped ${date(proof.stampedAt)}`
                : "No stamp receipt yet",
            "fine",
          ),
        );
        return item;
      }),
  );
}
function renderDeadline(snapshot: DeskSnapshot | undefined, dossier?: Dossier) {
  const reflection = snapshot?.status === "reflecting";
  const deadline = reflection
    ? snapshot.reflectionDueAt
    : snapshot?.status === "awaiting_signature"
      ? snapshot.signatureDueAt
      : null;
  const absolute = deadline
    ? (reflection ? "Reflection ends " : "Signature due ") + date(deadline)
    : "";
  text("case-deadline", absolute);
  element("deadline").title = absolute;
  if (!deadline || !dossier?.journey) return text("deadline", absolute);
  // Only a new server snapshot advances the countdown.
  const seconds = Math.ceil((deadline - dossier.capturedAt) / 1000);
  if (reflection)
    return text(
      "deadline",
      seconds > 0
        ? `Mandatory reflection · ${seconds}s remaining`
        : "Reflection elapsed · awaiting the final stamp",
    );
  const remaining = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  text(
    "deadline",
    seconds <= 0
      ? "Signature window elapsed · checking file"
      : dossier.journey.signatureReady
        ? `Sign within ${remaining}`
        : "Preparing the signature desk…",
  );
}
function renderCertificate(view: Dossier | undefined) {
  const certificate = view?.certificate;
  const cost = tickCost(view);
  text("tick-cost", cost);
  element("tick-cost").hidden = !cost;
  text("certificate-cost", cost);
  text("inquire", certificate ? "Ask if it’s really done" : "Ask for an update");
  element("certificate").hidden = !certificate;
  text(
    "certificate-notice",
    view?.certificateUnavailable
      ? "Completion is saved, but its certificate evidence is unavailable. The desk will retry this read."
      : "",
  );
  if (!certificate) {
    for (const id of [
      "certificate-file",
      "certificate-id",
      "certificate-date",
      "certificate-departments",
      "certificate-signed",
      "certificate-version",
    ])
      text(id, "");
    return;
  }
  text("certificate-file", certificate.applicationId);
  text("certificate-id", certificate.id);
  text("certificate-date", date(certificate.completedAt));
  text("certificate-departments", certificate.departments.join(", "));
  text("certificate-signed", date(certificate.signedAt));
  text(
    "certificate-version",
    `Application revision ${certificate.version} · workflow ${certificate.workflowVersion} · policy ${certificate.policyVersion}`,
  );
}
