import type { Dossier } from "./dossier-contracts.js";
import type { StampQueue } from "./journey-contracts.js";
import { terminalStatus } from "./paper-model.js";
import { type PrimitiveId, primitiveCatalog } from "./primitives.js";

export type Beat = { speaker: string; quote: string; visual: string };
const beats = {
  copies: {
    speaker: "Intake",
    quote: "One request. Three departments. Perfect.",
    visual: "copies",
  },
  ink: {
    speaker: "Permit office",
    quote: "The ink must recover between permits.",
    visual: "permits",
  },
  inquiries: {
    speaker: "Registry",
    quote: "Five inquiries. One very considered ‘no’.",
    visual: "inquiries",
  },
  archive: {
    speaker: "Archive",
    quote: "Three reports. One trip to the cabinet.",
    visual: "archive",
  },
  signature: {
    speaker: "Approvals",
    quote: "An overdue notice is already being prepared. Just in case.",
    visual: "signature",
  },
  cancel: {
    speaker: "Correspondence",
    quote: "Your signature cancelled the overdue notice. You’re welcome.",
    visual: "cancel",
  },
  reflection: {
    speaker: "Approvals",
    quote: "There is nothing you need to do. Please do it carefully.",
    visual: "reflection",
  },
  redundancy: {
    speaker: "Department of Redundancy",
    quote: "We asked to do it again. The answer was no.",
    visual: "redundancy",
  },
  evaluation: {
    speaker: "Quality assurance",
    quote: "We are now evaluating the explanation of the tick.",
    visual: "evaluation",
  },
  done: { speaker: "Reception", quote: "Let the record show: done.", visual: "done" },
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
  const speaker = "Records";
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
      quote: "The minister has declared this tick urgent.",
    };
  if (queue.routine !== "absent")
    return { visual, speaker, quote: "Strictly first come, first served." };
  return { visual, speaker, quote: "Please form a queue. Even if you’re alone." };
}
function consulting(view: Dossier): Beat {
  if (proofState(view, "invoke") === "Exercised")
    return { speaker: "Consultant", quote: "As I was saying, approved.", visual: "consultant-ok" };
  const failures = view.facts.consultantFailures;
  const quote =
    failures >= 2
      ? "Again. Fortunately, we kept the paperwork."
      : failures === 1
        ? "Our consultant has lost their train of thought."
        : "Please hold. Legal is consulting a consultant.";
  return { speaker: "Legal", quote, visual: "consultant" };
}
function registryBeat(view: Dossier, scene: string): Beat {
  const replied = proofState(view, "debounce") === "Exercised";
  if (scene === "inquiries") {
    if (replied) return beats.inquiries;
    return {
      speaker: "Registry",
      quote: view.journey?.paperwork?.inquiriesSent
        ? "Five copies of the same question. How thoughtful."
        : "Preparing a request for an update on the request.",
      visual: "asking",
    };
  }
  if (view.facts.archived === 3)
    return proofState(view, "batch") === "Exercised"
      ? beats.archive
      : { speaker: "Archive", quote: "Three reports filed.", visual: "archive" };
  return {
    speaker: "Archive",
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
    return { speaker: "Reception", quote: "An entire ministry. At your service.", visual: "goal" };
  const journey = view.journey;
  if (!journey) return null;
  const status = view.application.status;
  if (status === "completed") return completionBeat(view);
  if (terminalStatus(status)) return null;
  if (status === "reflecting") {
    if (journey.paperwork?.notice !== "cancelled")
      return { speaker: "Approvals", quote: "Signature recorded.", visual: "reflection" };
    return journey.scene === "reflection"
      ? { ...beats.reflection, visual: "cancel" }
      : beats.cancel;
  }
  if (status === "awaiting_signature")
    return journey.paperwork?.notice === "ready"
      ? beats.signature
      : {
          speaker: "Approvals",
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

function completionBeat(view: Dossier): Beat {
  const journey = view.journey;
  if (!journey) return beats.done;
  // The committed tick can arrive one poll before the first post-completion scene.
  if (journey.scene === "reflection" && collectingEvidence(view)) return beats.done;
  if (
    !["done", "redundancy"].includes(journey.scene) &&
    view.clerk?.text &&
    (view.clerk.acceptedObjectiveScores === 2 ||
      view.clerk.failedScores > 0 ||
      view.clerk.attributionFailed)
  )
    return {
      speaker: `Fixture clerk · ${view.clerk.variant} · ${view.clerk.acceptedObjectiveScores ?? 0}/2 checks recorded`,
      quote: view.clerk.text,
      visual: "done",
    };
  if (journey.scene === "done") return { ...beats.done, visual: "duplicate-pending" };
  if (journey.scene === "redundancy")
    return journey.proofs.some((p) => p.id === "fail-fast" && p.exercised)
      ? beats.redundancy
      : beats.done;
  if (view.clerk?.status === "failed")
    return {
      speaker: "Reception",
      quote: "Done. The explanation did not survive the paperwork.",
      visual: "done",
    };
  return collectingEvidence(view) ? beats.evaluation : beats.done;
}
