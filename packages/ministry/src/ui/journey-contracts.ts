import type { PrimitiveId } from "./primitives.js";

export type ExecutionKind =
  | "run"
  | "requested"
  | "returned"
  | "started"
  | "completed"
  | "error"
  | "cancelled"
  | "scene"
  | "fact";
export type ExecutionRecord = {
  applicationId: string;
  runId: string;
  functionId: string;
  stepId: string;
  kind: ExecutionKind;
  attempt: number;
  detail: Record<string, unknown>;
  at: number;
};
export type JourneyProof = {
  id: PrimitiveId;
  exercised: boolean;
  summary: string;
  runs: string[];
};
export type TicketState = "absent" | "waiting" | "active" | "pending" | "stamped";
export type StampQueue = {
  first: TicketState;
  routine: TicketState;
  minister: TicketState;
  other: TicketState;
  lead: "minister" | "routine" | null;
};
export type JourneyView = {
  paperwork: {
    dispatched: boolean;
    registered: boolean;
    inquiriesSent: boolean;
    notice: "waiting" | "ready" | "cancelled";
  } | null;
  queue: StampQueue | null;
  version: 1;
  scene: string;
  signatureReady: boolean;
  automaticReplies: number | null;
  proofs: JourneyProof[];
  observed: number;
  truncated: boolean;
  pending: boolean;
};
