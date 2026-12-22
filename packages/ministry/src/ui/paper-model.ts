import type { DeskSnapshot } from "./contracts.js";

type Primary = "request" | "sign" | "collect" | null;
type Paper = { stage: string; heading: string; guidance: string; primary: Primary };
const papers: Record<string, Paper> = {
  idle: {
    stage: "arrival",
    heading: "One small task.",
    guidance: "Should only take a moment.",
    primary: "request",
  },
  queued: {
    stage: "review",
    heading: "Please stand by.",
    guidance: "Your simple task is in the queue.",
    primary: null,
  },
  reviewing: {
    stage: "review",
    heading: "Please stand by.",
    guidance: "Three departments are considering your very small request.",
    primary: null,
  },
  awaiting_signature: {
    stage: "signature",
    heading: "Your signature, please.",
    guidance: "Please approve the approval.",
    primary: "sign",
  },
  reflecting: {
    stage: "reflection",
    heading: "A moment of reflection.",
    guidance: "Your signature is recorded. Your decision is being considered.",
    primary: null,
  },
  completed: {
    stage: "completion",
    heading: "Officially, done.",
    guidance: "An extraordinary amount of work. One tick.",
    primary: "collect",
  },
  withdrawn: {
    stage: "closed",
    heading: "Application withdrawn.",
    guidance: "A remarkable amount of work. No tick. This file is closed.",
    primary: "request",
  },
  rejected: {
    stage: "closed",
    heading: "Legal says no.",
    guidance: "Your application was declined. The checkbox stays unticked.",
    primary: "request",
  },
  expired: {
    stage: "closed",
    heading: "The window has closed.",
    guidance: "This application expired. A late signature cannot reopen it.",
    primary: "request",
  },
  failed: {
    stage: "closed",
    heading: "The process reached its limit.",
    guidance: "The checkbox stays unticked. Your case file has the paper trail.",
    primary: "request",
  },
};
export function paperFor(snapshot?: DeskSnapshot): Paper {
  return (
    papers[snapshot?.status ?? "idle"] ?? {
      stage: "review",
      heading: "Paperwork in progress.",
      guidance: "Reading the saved application.",
      primary: null,
    }
  );
}
export function terminalStatus(status?: string): boolean {
  return !!status && ["completed", "withdrawn", "rejected", "expired", "failed"].includes(status);
}
