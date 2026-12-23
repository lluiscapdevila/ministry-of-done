import type { DeskSnapshot } from "./contracts.js";
import { element, list, node, text } from "./dom.js";
import type { Dossier } from "./dossier-contracts.js";
import { renderEvidence, workflowPanel } from "./evidence.js";
import {
  fileRoom,
  gameCounters,
  handoff,
  handoffDialogue,
  roomActivity,
  rooms,
  stations,
} from "./game-model.js";
import { terminalStatus } from "./paper-model.js";
import { type PrimitiveId, primitiveCatalog, type RoomId, workflowStages } from "./primitives.js";

function staffOffice() {
  const sprite = document.querySelector<SVGGElement>("#clerk-sprite");
  const staff = document.querySelector<SVGGElement>("#staff");
  if (!sprite || !staff) throw new Error("Missing office staff");
  const actors = new Map<RoomId, SVGGElement>();
  for (const [index, { id }] of rooms.entries()) {
    const actor = sprite.cloneNode(true) as SVGGElement;
    actor.removeAttribute("id");
    const { x, y, coat, skin } = stations[id];
    actor.style.color = coat;
    actor.style.setProperty("--cheer", `${index * 100}ms`);
    actor.style.setProperty("--skin", skin);
    actor.style.setProperty("--x", `${x}px`);
    actor.style.setProperty("--y", `${y}px`);
    actor.style.setProperty("--pace", id === "review" ? "-14px" : y < 280 ? "26px" : "-30px");
    actor.style.setProperty("--delay", `-${index * 1.7}s`);
    actor.style.setProperty("--rest", x > stations[id].door ? "-1" : "1");
    staff.append(actor);
    actors.set(id, actor);
  }
  return actors;
}

function position(actor: SVGGElement) {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(actor).transform);
  return { x: matrix.m41, y: matrix.m42 };
}

function officeCelebration(stage: HTMLElement) {
  const shower = element("paper-shower");
  function stop() {
    delete stage.dataset.celebrating;
    shower.replaceChildren();
  }
  shower.addEventListener("animationend", (event) => {
    if (event.target === shower) stop();
  });
  function start() {
    for (const [index, room] of rooms.entries()) {
      const burst = node("div", "");
      burst.style.left = `${room.x}%`;
      burst.style.top = `${room.y}%`;
      for (let i = 0; i < 12; i++) {
        const scrap = node("i", "");
        scrap.style.setProperty("--drift", `${(i - 5.5) * 4}cqw`);
        scrap.style.setProperty("--rise", `-${10 + ((i * 7 + index) % 12)}cqw`);
        scrap.style.animationDelay = `${index * 100 + ((i * 5) % 12) * 32}ms`;
        burst.append(scrap);
      }
      shower.append(burst);
    }
    stage.dataset.celebrating = "";
  }
  return { start, stop };
}

function officeMotion() {
  const actors = staffOffice();
  const stage = element("office-stage");
  const party = officeCelebration(stage);
  const folder = element("travel-folder");
  const talk = element("clerk-talk");
  const duration = 5600;
  stage.style.setProperty("--trip", `${duration}ms`);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let previous: { id: string; room: RoomId } | undefined;
  let trips: Animation[] = [];

  function settle() {
    party.stop();
    for (const trip of trips) {
      trip.onfinish = null;
      trip.cancel();
    }
    trips = [];
    for (const actor of actors.values()) {
      actor.classList.remove("walking");
      actor.style.removeProperty("--face");
    }
    delete stage.dataset.handoff;
    text("sender-line", "");
    text("receiver-line", "");
  }
  function reset() {
    previous = undefined;
    settle();
  }
  document.addEventListener("visibilitychange", reset);
  reduced.addEventListener("change", reset);

  function walk(actor: Element, path: { x: number; y: number; offset: number }[]) {
    const frames = path.map(({ x, y, offset }) => ({
      transform: `translate(${x}px, ${y}px)`,
      offset,
    }));
    const trip = actor.animate(frames, { duration, fill: "both" });
    trips.push(trip);
    return trip;
  }

  return (snapshot: DeskSnapshot | undefined, room: RoomId, view?: Dossier) => {
    if (!snapshot || document.hidden || reduced.matches) return reset();
    const { id, status } = snapshot;
    const from = previous?.id === id ? previous.room : undefined;
    previous = { id, room };
    if (from === room) return;
    settle();
    if (!from) return;
    if (status === "completed") party.start();
    const sender = actors.get(from);
    const receiver = actors.get(room);
    if (!sender || !receiver) return;
    const route = handoff(from, room, position(sender), position(receiver));
    if (!route) return;
    const [line, reply] =
      terminalStatus(status) && status !== "completed"
        ? ["File closed.", "Cancel the confetti."]
        : handoffDialogue(room, view);
    talk.style.setProperty("--meeting", `${(route.middle / 960) * 100}%`);
    talk.dataset.sender = route.facing === 1 ? "left" : "right";
    text("sender-line", line);
    text("receiver-line", reply);
    stage.dataset.handoff = room;
    sender.style.setProperty("--face", String(route.facing));
    receiver.style.setProperty("--face", String(-route.facing));
    sender.classList.add("walking");
    receiver.classList.add("walking");
    walk(sender, route.sender);
    walk(receiver, route.receiver);
    walk(folder, route.folder).onfinish = settle;
  };
}

// All paths come from the compiled catalogs, never from receipts or run IDs.
function sourceLinks(files: string[]) {
  const sources = [...new Set(files)];
  list("room-source", sources.join(","), () =>
    sources.map((file) => {
      const link = document.createElement("a");
      link.href = `https://github.com/lluiscapdevila/ministry-of-done/blob/main/packages/ministry/src/workflows/${file}`;
      link.textContent = `↗ ${file}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      return link;
    }),
  );
}

function stageExplorer(cards: ReadonlyMap<PrimitiveId, HTMLButtonElement>) {
  const stages = workflowStages.map(({ label, ids }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-controls", "primitive-board");
    element("workflow-route").append(button);
    const group = ids.map((id) => {
      const card = cards.get(id);
      if (!card) throw new Error("Missing stage card");
      return card;
    });
    let index = -1;
    const next = () => group[(index + 1) % group.length];
    button.addEventListener("click", () => {
      const card = next();
      card?.focus({ preventScroll: true });
      if (card?.getAttribute("aria-expanded") === "true") card.scrollIntoView({ block: "nearest" });
      else card?.click();
    });
    return (selected?: PrimitiveId) => {
      index = selected ? ids.indexOf(selected) : -1;
      button.setAttribute("aria-pressed", String(index >= 0));
      button.setAttribute(
        "aria-label",
        `${label} · Inspect ${next()?.querySelector("strong")?.textContent}`,
      );
      if (index >= 0) text("room-stage", `${label} · ${index + 1} of ${ids.length}`);
    };
  });
  return (selected?: PrimitiveId) => {
    for (const update of stages) update(selected);
    element("room-stage").hidden = !selected;
    if (!selected) text("room-stage", "");
  };
}

// Exploration changes only the view. Business actions stay in the existing command client.
export function officeGame() {
  const moveFile = officeMotion();
  let selectedRoom: RoomId = "intake",
    selectedPrimitive: PrimitiveId | undefined,
    following = true;
  let current: DeskSnapshot | undefined, evidence: Dossier | undefined;
  let receipts: ReturnType<typeof renderEvidence>;
  const departments = new Map<RoomId, HTMLElement>();
  const roomButtons = new Map<RoomId, HTMLButtonElement>();
  const primitiveButtons = new Map<PrimitiveId, HTMLButtonElement>();
  function select(room: RoomId, primitive?: PrimitiveId) {
    selectedRoom = room;
    selectedPrimitive = primitive;
    following = false;
    renderSelection();
  }
  for (const [index, room] of rooms.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "room";
    button.dataset.room = room.id;
    const department = node("div", "", "map-department");
    department.style.setProperty("--cheer", `${index * 100}ms`);
    department.append(node("span", room.name));
    departments.set(room.id, department);
    element("departments").append(department);
    for (const tile of [button, department]) {
      tile.style.setProperty("--column", String(index % 3));
      tile.style.setProperty("--row", String(Math.floor(index / 3)));
    }
    button.setAttribute("aria-controls", "room-inspector");
    button.append(
      node("span", room.name, "room-name"),
      node("span", room.subtitle, "room-subtitle"),
    );
    button.addEventListener("click", () => select(room.id));
    button.addEventListener("keydown", (event) => {
      const row = Math.floor(index / 3),
        column = index % 3;
      const neighbors: Record<string, number> = {
        ArrowRight: row * 3 + ((column + 1) % 3),
        ArrowLeft: row * 3 + ((column + 2) % 3),
        ArrowDown: (index + 3) % rooms.length,
        ArrowUp: (index + rooms.length - 3) % rooms.length,
      };
      const nextIndex = neighbors[event.key];
      if (nextIndex === undefined) return;
      event.preventDefault();
      const next = rooms[nextIndex];
      if (next) {
        select(next.id);
        roomButtons.get(next.id)?.focus();
      }
    });
    roomButtons.set(room.id, button);
    element("office-rooms").append(button);
  }
  for (const [index, primitive] of primitiveCatalog.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primitive-card";
    button.dataset.mechanism = primitive.id;
    button.setAttribute("aria-controls", "room-inspector");
    button.append(
      node("span", String(index + 1).padStart(2, "0"), "primitive-number"),
      node("strong", primitive.name),
      node("code", primitive.api),
      node("span", "In code", "implemented"),
    );
    button.addEventListener("click", () => {
      const expand = selectedPrimitive !== primitive.id;
      select(primitive.room, expand ? primitive.id : undefined);
      if (expand) element("room-inspector").scrollIntoView({ block: "nearest" });
      button.scrollIntoView({ block: "nearest" });
    });
    primitiveButtons.set(primitive.id, button);
    element("primitive-board").append(button);
  }
  element("follow-file").addEventListener("click", () => {
    following = true;
    selectedPrimitive = undefined;
    renderSelection();
  });
  const renderProofs = workflowPanel(primitiveButtons);
  const renderStage = stageExplorer(primitiveButtons);
  function renderSelection() {
    if (following) selectedRoom = fileRoom(current, evidence?.journey?.scene);
    renderStage(selectedPrimitive);
    renderInspector();
    for (const [id, button] of roomButtons) {
      const selected = id === selectedRoom;
      button.setAttribute("aria-pressed", String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    for (const primitive of primitiveCatalog) {
      const button = primitiveButtons.get(primitive.id);
      button?.setAttribute("aria-expanded", String(selectedPrimitive === primitive.id));
      button?.classList.toggle("room-related", selectedRoom === primitive.room);
    }
    element("follow-file").setAttribute("aria-pressed", String(following));
  }
  const verification = element<HTMLDetailsElement>("room-code");
  verification.addEventListener("toggle", () => {
    if (verification.open) verification.scrollIntoView({ block: "nearest" });
  });
  function placeInspector() {
    const target = selectedPrimitive
      ? primitiveButtons.get(selectedPrimitive)
      : element("office-panel");
    const inspector = element("room-inspector");
    if (target && inspector.previousElementSibling !== target) {
      verification.open = false;
      target.after(inspector);
    }
  }
  function renderInspector() {
    placeInspector();
    const room = rooms.find((room) => room.id === selectedRoom) ?? rooms[0];
    const catalog = receipts ?? primitiveCatalog;
    const primitive = catalog.find((item) => item.id === selectedPrimitive);
    text("room-title", primitive?.name ?? room.name);
    text("room-quote", primitive?.description ?? room.quote);
    text("room-detail", primitive?.limit ?? room.detail);
    text("room-activity", roomActivity(room.id, current, evidence));
    const related = primitive ? [primitive] : catalog.filter((item) => item.room === room.id);
    text("room-apis", related.map((item) => item.api).join(" · "));
    const files = related.flatMap((item) =>
      evidence && !evidence.journey ? [item.source] : [...item.journeySources],
    );
    sourceLinks(files);
    text("room-command", [...new Set(related.map((item) => item.command))].join("\n"));
    const receipt = receipts?.find((item) => item.id === selectedPrimitive);
    const observed = receipt?.observation;
    const detail = element("receipt-detail");
    detail.hidden = !receipt;
    text(
      "receipt-detail",
      receipt
        ? `${receipt.state} · workflows/${files.join(" · workflows/")} · ${receipt.proof?.runs.join(" · ") || "No native run recorded"}`
        : "",
    );
    text(
      "room-observation",
      observed ??
        (primitive
          ? "In code · File an application to collect live receipts."
          : "Explore the office. Your file changes only through the application controls."),
    );
  }
  function renderLocation(room: (typeof rooms)[number]) {
    const award = current?.status === "completed" ? " · Tick of the Year" : "";
    text("file-location", current ? `File location: ${room.name}${award}` : "");
    const marker = element("case-marker");
    marker.hidden = !current;
    marker.style.setProperty("--file-x", `${room.x}%`);
    marker.style.setProperty("--file-y", `${room.y}%`);
    element("office-stage").dataset.activeRoom = room.id;
    element("office-stage").dataset.state = current?.status ?? "idle";
    moveFile(current, room.id, evidence);
  }
  function render() {
    text(
      "file-outcome",
      current
        ? `${current.status === "completed" ? "One checkbox ticked" : current.status.replaceAll("_", " ")} · ${current.reports.length} department reports · ${evidence?.facts.stamps ?? 0} stamps`
        : "One checkbox. An entire ministry.",
    );
    receipts = renderEvidence(evidence);
    renderProofs(evidence);
    text("workflow-ticks", current?.status === "completed" ? "1" : "0");
    const activeRoom = fileRoom(current, evidence?.journey?.scene);
    for (const [id, button] of roomButtons) {
      const here = !!current && id === activeRoom;
      button.classList.toggle("file-here", here);
      departments.get(id)?.classList.toggle("file-here", here);
    }
    renderSelection();
    const room = rooms.find((room) => room.id === activeRoom) ?? rooms[0];
    renderLocation(room);
    const counts = gameCounters(current, evidence);
    text("game-approvals", `${counts.reports} / ${counts.requiredReports}`);
    text("game-receipts", current && !evidence ? "…" : String(counts.receipts));
    text("game-outcome", counts.outcome);
    text(
      "game-file-status",
      current
        ? `${current.status.replaceAll("_", " ")} · ${room.name}`
        : "No file yet. The offices are standing by.",
    );
  }
  return (snapshot?: DeskSnapshot, dossier?: Dossier) => {
    if (current?.id !== snapshot?.id) {
      following = true;
      selectedPrimitive = undefined;
    }
    current = snapshot;
    evidence = dossier?.application.id === snapshot?.id ? dossier : undefined;
    render();
  };
}
