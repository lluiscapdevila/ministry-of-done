import type { DeskSnapshot } from "./contracts.js";
import type { Dossier } from "./dossier-contracts.js";
import { proofState } from "./journey-model.js";
import type { RoomId } from "./primitives.js";

export const rooms = [
  {
    id: "intake",
    name: "Intake",
    subtitle: "Department of beginning",
    quote: "“Before we begin, please apply to begin.”",
    detail:
      "Open a file. Every accepted action gets a receipt, so reloading never starts your paperwork from scratch.",
    x: 17,
    y: 35,
  },
  {
    id: "review",
    name: "Review committee",
    subtitle: "Three opinions required",
    quote: "“We have unanimously agreed to consult someone.”",
    detail:
      "Records, Compliance and Legal work on the same form. Legal has its own delightfully unreliable consultant.",
    x: 50,
    y: 35,
  },
  {
    id: "approval",
    name: "Approval chamber",
    subtitle: "Your signature, eventually",
    quote: "“Approved. We must now think about that.”",
    detail:
      "You supply the signature. A short reflection period follows; withdrawing still closes the file without a tick.",
    x: 83,
    y: 35,
  },
  {
    id: "queue",
    name: "Stamp & permit office",
    subtitle: "Please remain in order",
    quote: "“The queue is fair. The minister is fairer.”",
    detail:
      "Stamps share keyed queues, ministerial jobs have priority, and permits are issued at a limited rate.",
    x: 17,
    y: 88,
  },
  {
    id: "registry",
    name: "Central registry",
    subtitle: "The filing is the work",
    quote: "“Your repeated inquiries have been bundled into one sigh.”",
    detail:
      "Repeated inquiries are coalesced. Department reports travel to the archive in batches.",
    x: 50,
    y: 88,
  },
  {
    id: "clerks",
    name: "Explanation lounge",
    subtitle: "A study in unnecessary prose",
    quote: "“But was the explanation of the checkbox clear?”",
    detail:
      "After completion, a fixture clerk explains the decision. Your clarity rating belongs to that original explanation.",
    x: 83,
    y: 88,
  },
] as const;
const stageRoom: Record<string, RoomId> = {
  queued: "intake",
  reviewing: "review",
  awaiting_signature: "approval",
  reflecting: "approval",
  completed: "clerks",
  withdrawn: "registry",
  expired: "registry",
  rejected: "review",
  failed: "review",
};
export function fileRoom(snapshot?: DeskSnapshot, scene?: string): RoomId {
  if (snapshot?.status === "reviewing" && scene) {
    if (scene === "copies") return "intake";
    if (["desk", "minister", "ink"].includes(scene)) return "queue";
    if (["inquiries", "archive"].includes(scene)) return "registry";
  }
  return stageRoom[snapshot?.status ?? ""] ?? "intake";
}
// Feet and door centres in ministry.svg coordinates. Only direct successors get a walk.
export const stations = {
  intake: { next: "review", x: 225, y: 145, door: 164, coat: "#28769b", skin: "#f5ba88" },
  review: { next: "queue", x: 550, y: 180, door: 480, coat: "#b94639", skin: "#cc845f" },
  queue: { next: "registry", x: 232, y: 435, door: 164, coat: "#7c5797", skin: "#ffce95" },
  registry: { next: "approval", x: 481, y: 458, door: 480, coat: "#216b69", skin: "#ad664c" },
  approval: { next: "clerks", x: 722, y: 142, door: 796, coat: "#9b4657", skin: "#f6b885" },
  clerks: { next: null, x: 794, y: 460, door: 796, coat: "#4161a1", skin: "#d88e61" },
} satisfies Record<
  RoomId,
  { x: number; y: number; door: number; coat: string; skin: string; next: RoomId | null }
>;

type Point = { x: number; y: number };
type Stop = Point & { offset: number };

function meetInHall(start: Point, door: number, meeting: number, opposite: boolean): Stop[] {
  const turn = start.y < 280 ? 226 : 372;
  return [
    { ...start, offset: 0 },
    { x: start.x, y: turn, offset: 0.06 },
    { x: door, y: turn, offset: 0.11 },
    { x: opposite ? meeting : door, y: 302, offset: opposite ? 0.22 : 0.17 },
    { x: meeting, y: 302, offset: 0.24 },
  ];
}

function returnTrip(path: Stop[]) {
  return path
    .slice()
    .reverse()
    .map(({ x, y, offset }) => ({ x, y, offset: 1 - offset }));
}

function carried(path: Stop[], facing: number) {
  return path.map(({ x, y, offset }) => ({ x: x + facing * 19, y: y - 20, offset }));
}

export function handoff(from: RoomId, to: RoomId, sender: Point, receiver: Point) {
  if (stations[from].next !== to) return;
  const left = stations[from].door;
  const right = stations[to].door;
  const middle = (left + right) / 2;
  const facing = left <= right ? 1 : -1;
  // Opposite doors open onto the same tile. Split before reaching the hall.
  const give = meetInHall(sender, left, middle - facing * 40, left === right);
  const take = meetInHall(receiver, right, middle + facing * 40, left === right);
  return {
    facing,
    middle,
    sender: [...give, ...returnTrip(give)],
    receiver: [...take, ...returnTrip(take)],
    folder: [
      ...carried(give, facing),
      { x: middle - facing * 21, y: 282, offset: 0.44 },
      { x: middle, y: 272, offset: 0.5 },
      { x: middle + facing * 21, y: 282, offset: 0.56 },
      { x: middle + facing * 21, y: 282, offset: 0.72 },
      ...carried(returnTrip(take), facing),
    ],
  };
}

// Only tease a particular outcome when the same file has evidence for it.
export function handoffDialogue(room: RoomId, view?: Dossier): [string, string] {
  switch (room) {
    case "intake":
    case "review":
      return ["Just one box.", "Call Bernard."];
    case "queue":
      return proofState(view, "invoke") === "Exercised"
        ? ["Third try worked!", "Bill all three."]
        : ["Ready to stamp?", "Get in line."];
    case "registry":
      if (view?.journey?.queue?.lead === "minister") return ["Minister cut in.", "He IS the line."];
      if (view?.journey?.queue?.lead === "routine") return ["A2 went first.", "Who allowed that?"];
      return ["Ink dry yet?", "Ask in writing."];
    case "approval":
      return proofState(view, "debounce") === "Exercised"
        ? ["Five inquiries.", "One reply. Generous."]
        : ["More paperwork?", "We call it closure."];
    case "clerks":
      return ["Box ticked.", "Tell the Minister."];
  }
}

function registryActivity(view: Dossier) {
  const { archived, replies } = view.facts;
  if (!view.journey) return `${archived} reports archived · ${replies} replies`;
  const count = view.journey.automaticReplies;
  const automatic =
    count === null
      ? "Automatic replies unavailable"
      : `${count} automatic ${count === 1 ? "reply" : "replies"}`;
  return `${archived} reports archived · ${automatic} · ${view.facts.inquiries} visitor inquiries · ${replies} visitor ${replies === 1 ? "reply" : "replies"}`;
}
export function roomActivity(room: RoomId, snapshot?: DeskSnapshot, dossier?: Dossier): string {
  if (!snapshot) return "Office ready";
  if (room === "intake") return `File accepted · revision ${snapshot.version}`;
  if (room === "review")
    return `${snapshot.reports.filter((report) => report.approved).length} / ${snapshot.requiredDepartments.length} approvals recorded`;
  if (room === "approval")
    return snapshot.signatureRecorded ? "Signature recorded" : "No signature recorded";
  if (!dossier) return "Reading saved evidence…";
  return {
    queue: `${dossier.facts.stamps} stamps · ${dossier.facts.permits} permits`,
    registry: registryActivity(dossier),
    clerks: dossier.clerk
      ? `${dossier.clerk.acceptedScores} local score acknowledgements`
      : "No explanation recorded yet",
  }[room];
}
export function gameCounters(snapshot?: DeskSnapshot, dossier?: Dossier) {
  return {
    reports: snapshot?.reports.filter((report) => report.approved).length ?? 0,
    requiredReports: snapshot?.requiredDepartments.length ?? 3,
    receipts: dossier?.facts.receipts ?? 0,
    outcome: snapshot?.status === "completed" ? "1 / 1" : "0 / 1",
  };
}
