import { element, list, node, text } from "./dom.js";
import type { Dossier } from "./dossier-contracts.js";
import { fileRoom, stations } from "./game-model.js";
import type { StampQueue, TicketState } from "./journey-contracts.js";
import { type Beat, parallelNote, proofState } from "./journey-model.js";
import type { RoomId } from "./primitives.js";

function slip(label: string, value: string, urgent = false) {
  const paper = node("div", label, `journey-slip${urgent ? " urgent" : ""}`);
  paper.append(node("strong", value));
  return paper;
}
function stamp(label: string) {
  return node("div", label, "journey-stamp");
}
function consultation(view: Dossier, approved: boolean) {
  const failed = view.facts.consultantFailures;
  const log = node("div", "", "call-log");
  log.append(
    node(
      "strong",
      view.journey?.paperwork?.registered ? "REG 01 · ON FILE" : "Registration pending",
    ),
  );
  for (let i = 1; i <= 3; i++) {
    const status =
      i <= failed
        ? "Disconnected"
        : i === 3 && approved
          ? "Approved"
          : i <= view.facts.consultantAttempts
            ? "Calling…"
            : "Waiting";
    log.append(node("div", `Call 0${i} · ${status}`));
  }
  return [node("div", "", "pixel-clerk"), log];
}
function cabinet(view: Dossier) {
  const filed = view.facts.archived === 3;
  const drawer = node("div", "", "cabinet");
  drawer.dataset.filed = String(filed);
  drawer.append(
    node("span", "D–01"),
    node("span", "D–02"),
    node("span", "D–03"),
    node("strong", `${view.facts.archived} / 3 filed`),
  );
  const result = [drawer];
  if (proofState(view, "debounce") === "Exercised") result.unshift(stamp("REPLY · NO"));
  return result;
}
function questions(view: Dossier, replied: boolean) {
  if (!view.journey?.paperwork?.inquiriesSent && !replied) return [slip("Draft", "Done yet?")];
  const fan = node("div", "", "questions");
  for (let i = 1; i <= 5; i++) fan.append(node("span", `0${i} · Done yet?`));
  return replied ? [fan, stamp("REPLY · NO")] : [fan];
}
function copies(view: Dossier) {
  return ["Records", "Compliance", "Legal"].map((name, i) => {
    const report = view.departments.find((d) => d.id === name.toLowerCase());
    const state = report?.approved
      ? "Approved"
      : view.journey?.paperwork?.dispatched
        ? "Sent"
        : "Copy";
    return slip(name, `D–01/${i + 1} · ${state}`);
  });
}
function papers(visual: string, view: Dossier): HTMLElement[] {
  switch (visual) {
    case "copies":
      return copies(view);
    case "consultant":
    case "consultant-ok":
      return consultation(view, visual === "consultant-ok");
    case "asking":
    case "inquiries":
      return questions(view, visual === "inquiries");
    case "archive":
    case "filing":
      return cabinet(view);
    case "permits":
      return [1, 2, 3].map((i) =>
        slip(`Permit 0${i}`, i <= view.facts.permits ? "Issued" : "Waiting"),
      );
    case "signature":
      return view.journey?.paperwork?.notice === "ready"
        ? [node("div", "Overdue notice · queued", "notice-printer")]
        : [];
    case "cancel":
      return [node("div", "Overdue notice · cancelled", "notice-printer retracted")];
    case "duplicate-pending":
      return [node("div", "Checking whether a second tick is permitted…", "fine")];
    case "evaluation":
      return [stamp("EXPLANATION · UNDER REVIEW")];
    default:
      return [];
  }
}
function sceneKey(view: Dossier | undefined, visual: string) {
  const f = view?.facts;
  return JSON.stringify([
    view?.application.id,
    visual,
    f?.reports,
    f?.consultantAttempts,
    f?.consultantFailures,
    f?.permits,
    f?.archived,
    view?.journey?.paperwork,
    proofState(view, "debounce"),
  ]);
}
const labels: Record<TicketState, string> = {
  absent: "",
  waiting: "Waiting",
  active: "At desk",
  pending: "Pending",
  stamped: "Stamped",
};
const names = { first: "A1", routine: "A2", minister: "MIN", other: "B1" } as const;
function updateTicket(job: keyof typeof names, state: TicketState) {
  const ticket = element(`ticket-${job}`);
  if (ticket.dataset.state === state) return;
  ticket.dataset.state = state;
  text(`caption-${job}`, labels[state]);
}
function renderQueue(id: string, q: StampQueue, confirmed: boolean) {
  // Retain the same tickets between reads. CSS only moves changed positions and poses.
  list("journey-theatre", `queue-${id}`, () => {
    const template = element<HTMLTemplateElement>("queue-template");
    const lanes = template.content.firstElementChild?.cloneNode(true);
    if (!(lanes instanceof HTMLElement)) throw new Error("Missing stamp queue");
    return [lanes];
  });
  const records = element("records-lane");
  records.dataset.lead = q.lead ?? "";
  element("queue-intake").hidden = [q.first, q.routine, q.minister].some((s) => s !== "absent");
  records.dataset.busy = String([q.first, q.routine, q.minister].includes("active"));
  element("compliance-lane").dataset.busy = String(q.other === "active");
  const jobs = ["first", "routine", "minister", "other"] as const;
  for (const job of jobs) updateTicket(job, q[job]);
  const note = parallelNote(q, confirmed);
  text("parallel-note", note);
  const status = jobs
    .filter((job) => q[job] !== "absent")
    .map((job) => `${names[job]} ${labels[q[job]]}`);
  text("queue-status", status.length ? `${status.join(", ")}. ${note}` : "");
}
const asides: Record<RoomId, string> = {
  intake: "I used to tick my own boxes. Then they made me a manager.",
  review: "Bernard charges by the minute. We pay him to round up.",
  queue: "Take a number. The machine is in the queue for repairs.",
  registry: "I filed a complaint about this cabinet. It’s in here somewhere.",
  approval: "My signature was rejected once. Apparently I’d signed in the wrong blue.",
  clerks: "I wrote a shorter explanation. It needed a longer explanation.",
};

// A new line ends the aside. Repeated reads of the same line leave the player in control.
function showDialogue(view: Dossier | undefined, beat: Beat) {
  const panel = element("journey-dialogue");
  const key = JSON.stringify([view?.application.id, beat.speaker, beat.quote]);
  if (panel.dataset.line === key) return;
  panel.dataset.line = key;
  const room =
    beat.visual === "done" ? "intake" : fileRoom(view?.application, view?.journey?.scene);
  const portrait = element<HTMLButtonElement>("portrait");
  portrait.style.color = stations[room].coat;
  portrait.style.setProperty("--skin", stations[room].skin);
  portrait.setAttribute("aria-label", `Talk to ${beat.speaker}`);
  text("journey-speaker", beat.speaker);
  function reply(aside: boolean) {
    portrait.setAttribute("aria-pressed", String(aside));
    text("journey-quote", aside ? asides[room] : beat.quote);
  }
  reply(false);
  portrait.onclick = () => reply(portrait.getAttribute("aria-pressed") !== "true");
}
export function renderJourneyBeat(
  view: Dossier | undefined,
  hasApplication: boolean,
  beat: Beat | null,
) {
  const denied = proofState(view, "fail-fast") === "Exercised";
  element("completion-record").classList.toggle("denied", denied);
  text("completion-record", denied ? "1 completion · 1 duplicate denied" : "COMPLETION RECORDED");
  if (beat?.visual !== "queue" || !view?.journey?.queue) text("queue-status", "");
  const visible = !!beat && (!hasApplication || !!view?.journey);
  element("journey-dialogue").hidden = !visible;
  element("journey-theatre").hidden = !visible;
  if (!visible || !beat) {
    delete element("journey-dialogue").dataset.line;
    return;
  }
  showDialogue(view, beat);
  const simple = ["goal", "reflection", "done", "redundancy"].includes(beat.visual);
  element("journey-theatre").hidden = simple;
  element("journey-theatre").dataset.scene = beat.visual;
  if (beat.visual === "queue" && view?.journey?.queue) {
    element("goal").hidden = true;
    renderQueue(
      view.application.id,
      view.journey.queue,
      proofState(view, "concurrency") === "Exercised",
    );
    return;
  }
  list("journey-theatre", sceneKey(view, beat.visual), () =>
    simple || !view ? [] : papers(beat.visual, view),
  );
  if (!["goal", "done", "duplicate-pending", "redundancy", "evaluation"].includes(beat.visual))
    element("goal").hidden = true;
}
