import type { Dossier } from "./dossier-contracts.js";
import { collectingEvidence } from "./journey-model.js";
import { terminalStatus } from "./paper-model.js";

export const pollingIntervals = { active: 500, settled: 10000, unavailable: 15000 } as const;

function clerkPending(view: Dossier): boolean {
  if (view.workflowVersion === "v1" || view.application.status !== "completed") return false;
  const clerk = view.clerk;
  if (!clerk || clerk.status === "pending") return true;
  if (clerk.attributionFailed) return false;
  if (!clerk.attributed) return true;
  const objectiveScores = clerk.status === "ready" ? 2 : clerk.failure === "invalid_output" ? 1 : 0;
  const expected = objectiveScores + Number(clerk.rating !== null);
  return clerk.acceptedScores + clerk.failedScores < expected;
}

export function pollInterval(view: Dossier | undefined, failures = 0): number {
  if (failures)
    return Math.min(1000 * 2 ** Math.min(failures - 1, 4), pollingIntervals.unavailable);
  if (!view || !terminalStatus(view.application.status)) return pollingIntervals.active;
  if (collectingEvidence(view)) return pollingIntervals.active;
  if (view.facts.pendingDeliveries || view.certificateUnavailable || clerkPending(view))
    return pollingIntervals.active;
  // Keep observing late diagnostics, operator recovery and changes made in other tabs.
  return pollingIntervals.settled;
}

// One read at a time; requests made during a read coalesce into one follow-up.
export function dossierPoller(read: () => Promise<unknown>, delay: () => number | null) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let requested = false;
  function pause() {
    clearTimeout(timer);
    timer = undefined;
  }
  function schedule(milliseconds: number | null) {
    pause();
    if (milliseconds !== null && !document.hidden)
      timer = setTimeout(() => void run(), milliseconds);
  }
  async function run() {
    if (running) {
      requested = true;
      return;
    }
    if (document.hidden || delay() === null) return;
    running = true;
    try {
      await read();
    } finally {
      running = false;
      const next = delay();
      schedule(requested && next !== null ? 0 : next);
      requested = false;
    }
  }
  function wake() {
    pause();
    void run();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
    else wake();
  });
  return { wake };
}
