import type { Dossier } from "./dossier-contracts.js";
import type { StampQueue } from "./journey-contracts.js";
import { terminalStatus } from "./paper-model.js";
import { type PrimitiveId, primitiveCatalog } from "./primitives.js";

export type Beat = { speaker: string; quote: string; visual: string };
const beats = {
  copies: {
    speaker: "Margaret · Intake",
    quote: "One copy for each department. Nobody gets the original.",
    visual: "copies",
  },
  ink: {
    speaker: "Gary · Permits",
    quote: "The ink must recover between permits.",
    visual: "permits",
  },
  inquiries: {
    speaker: "Arthur · Registry",
    quote: "Five inquiries. One very considered ‘no’.",
    visual: "inquiries",
  },
  archive: {
    speaker: "Arthur · Archive",
    quote: "Three reports. One trip to the cabinet.",
    visual: "archive",
  },
  signature: {
    speaker: "Patricia · Compliance",
    quote: "An overdue notice is already being prepared. Just in case.",
    visual: "signature",
  },
  cancel: {
    speaker: "Patricia · Correspondence",
    quote: "Your signature cancelled the overdue notice. You’re welcome.",
    visual: "cancel",
  },
  reflection: {
    speaker: "Patricia · Compliance",
    quote: "There is nothing you need to do. Please do it carefully.",
    visual: "reflection",
  },
  redundancy: {
    speaker: "Department of Redundancy",
    quote: "A second tick? Have we learned nothing from 1987?",
    visual: "redundancy",
  },
  evaluation: {
    speaker: "Quality assurance",
    quote: "We are now evaluating the explanation of the tick.",
    visual: "evaluation",
  },
  done: { speaker: "Margaret · Reception", quote: "Let the record show: done.", visual: "done" },
} satisfies Record<string, Beat>;
export function collectingEvidence(view: Dossier): boolean {
  if (!view.journey?.pending || view.journey.truncated) return false;
  if (!terminalStatus(view.application.status)) return true;
  return (
    view.application.status === "completed" &&
    !!view.certificate &&
    view.capturedAt - view.certificate.completedAt < 30000
  );
}
export function proofState(view: Dossier | undefined, id: PrimitiveId) {
  if (!view?.journey) return "In code";
  if (view.journey.truncated) return "Unavailable";
  if (view.journey.proofs.some((p) => p.id === id && p.exercised)) return "Exercised";
  return collectingEvidence(view) ? "Pending" : "Unavailable";
}
// One native run may be cited by several different primitives.
export function distinctRuns(view?: Dossier) {
  if (!view?.journey || view.journey.truncated) return "—";
  const runs = view.journey.proofs.flatMap((proof) => proof.runs);
  return String(new Set(runs).size);
}

export function progress(view?: Dossier) {
  const total = primitiveCatalog.length;
  if (!view?.journey)
    return { count: String(total), label: `${total} Inngest primitives`, complete: false };
  if (view.journey.truncated) return { count: "—", label: "Evidence incomplete", complete: false };
  const count = primitiveCatalog.filter((p) => proofState(view, p.id) === "Exercised").length;
  const complete = count === total && view.application.status === "completed";
  const tally = `${count}/${total} exercised`;
  const finalizing =
    view.application.status === "completed" && collectingEvidence(view) && !complete;
  return {
    count: `${count} / ${total}`,
    label: finalizing ? `Finalizing · ${tally}` : tally,
    complete,
  };
}
export function parallelNote(queue: StampQueue, confirmed: boolean) {
  if (queue.other === "stamped" && queue.first === "active")
    return "B1 finished while A1 is still at the desk.";
  if (queue.other === "stamped" && confirmed) return "B1 finished before A1 at the other desk.";
  return "This desk has its own queue.";
}
function queueBeat(queue: StampQueue | null): Beat {
  const visual = "queue";
  const speaker = "Gary · Records";
  if (!queue) return { visual, speaker, quote: "The queue register is unavailable." };
  if (queue.lead === "minister")
    return {
      visual,
      speaker: "Minister’s office",
      quote: "The minister passed A2. Order has been restored.",
    };
  if (queue.lead === "routine")
    return { visual, speaker, quote: "A2 went before the minister. Someone followed the rules." };
  if (queue.minister !== "absent")
    return {
      visual,
      speaker: "Minister’s office",
      quote: "I have a meeting about queues. I can’t possibly wait.",
    };
  if (queue.routine !== "absent")
    return { visual, speaker, quote: "Strictly first come, first served." };
  return { visual, speaker, quote: "Please form a queue. Even if you’re alone." };
}
function consulting(view: Dossier): Beat {
  if (proofState(view, "invoke") === "Exercised")
    return {
      speaker: "Bernard · Consultant",
      quote: "Approved. All three calls are billable.",
      visual: "consultant-ok",
    };
  const failures = view.facts.consultantFailures;
  const quote =
    failures >= 2
      ? "Lost the line again. Still on the clock."
      : failures === 1
        ? "We seem to have lost Bernard. His meter is still running."
        : "Legal has hired Bernard to look into the matter.";
  return { speaker: "Legal", quote, visual: "consultant" };
}
function registryBeat(view: Dossier, scene: string): Beat {
  const replied = proofState(view, "debounce") === "Exercised";
  if (scene === "inquiries") {
    if (replied) return beats.inquiries;
    return {
      speaker: "Arthur · Registry",
      quote: view.journey?.paperwork?.inquiriesSent
        ? "Five copies of the same question. How thoughtful."
        : "Preparing a request for an update on the request.",
      visual: "asking",
    };
  }
  if (view.facts.archived === 3)
    return proofState(view, "batch") === "Exercised"
      ? beats.archive
      : { speaker: "Arthur · Archive", quote: "Three reports filed.", visual: "archive" };
  return {
    speaker: "Arthur · Archive",
    quote: replied
      ? "Five inquiries. One very considered ‘no’."
      : "Please hold while we locate the cabinet.",
    visual: "filing",
  };
}
function reviewBeat(view: Dossier, scene: string): Beat {
  // Keep the observed order visible during the existing ink preparation step.
  if (
    scene === "desk" ||
    scene === "minister" ||
    (scene === "ink" && view.facts.permits === 0 && view.journey?.queue?.lead)
  )
    return queueBeat(view.journey?.queue ?? null);
  if (scene.startsWith("consultant-")) return consulting(view);
  if (scene === "archive" || scene === "inquiries") return registryBeat(view, scene);
  return new Map(Object.entries(beats)).get(scene) ?? beats.copies;
}
export function journeyBeat(view?: Dossier): Beat | null {
  if (!view)
    return {
      speaker: "Margaret · Reception",
      quote: "The National Completion Act of 1987 forbids ticking your own box.",
      visual: "goal",
    };
  const journey = view.journey;
  if (!journey) return null;
  const status = view.application.status;
  if (status === "completed") return completionBeat(view);
  if (terminalStatus(status)) return null;
  if (status === "reflecting") {
    if (journey.paperwork?.notice !== "cancelled")
      return {
        speaker: "Patricia · Compliance",
        quote: "Signature recorded.",
        visual: "reflection",
      };
    return journey.scene === "reflection"
      ? { ...beats.reflection, visual: "cancel" }
      : beats.cancel;
  }
  if (status === "awaiting_signature")
    return journey.paperwork?.notice === "ready"
      ? beats.signature
      : {
          speaker: "Patricia · Compliance",
          quote: "Your paperwork is ready for inspection.",
          visual: "signature",
        };
  return reviewBeat(view, journey.scene);
}
export function signatureAvailable(view?: Dossier): boolean {
  return (
    !!view && (view.scenario !== "ministry-journey-v1" || view.journey?.signatureReady === true)
  );
}

// Only quote a duration if both ends of this file are in the saved record.
export function tickCost(view?: Dossier) {
  if (!view?.certificate || view.application.status !== "completed") return "";
  const { reports, consultantAttempts, stamps } = view.facts;
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const costs = [
    count(reports, "report"),
    count(consultantAttempts, "consultant call"),
    count(stamps, "stamp"),
  ];
  const start = view.timeline.entries.find((entry) => entry.kind === "requested")?.at;
  const end = view.certificate.completedAt;
  if (start !== undefined && end >= start) costs.push(`${((end - start) / 1000).toFixed(1)}s`);
  return costs.join(" · ");
}

function completionBeat(view: Dossier): Beat {
  const journey = view.journey;
  if (!journey) return beats.done;
  // The committed tick can arrive one poll before the first post-completion scene.
  if (journey.scene === "reflection" && collectingEvidence(view)) return beats.done;
  if (journey.scene === "done") return { ...beats.done, visual: "duplicate-pending" };
  if (journey.scene === "redundancy")
    return proofState(view, "fail-fast") === "Exercised" ? beats.redundancy : beats.done;
  if (view.clerk?.status === "failed")
    return {
      speaker: "Margaret · Reception",
      quote: "Done. The explanation did not survive the paperwork.",
      visual: "done",
    };
  if (collectingEvidence(view)) return beats.evaluation;
  return { ...beats.done, quote: "Thank you for your patience. It has been added to your file." };
}
