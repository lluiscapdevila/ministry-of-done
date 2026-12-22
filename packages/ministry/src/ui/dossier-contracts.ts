import type { ClerkView } from "./clerk-contracts.js";
import type { DeskSnapshot } from "./contracts.js";
import type { JourneyView } from "./journey-contracts.js";
export type TimelineEntry = {
  id: string;
  kind: string;
  outcome: string;
  fromStatus: string | null;
  toStatus: string;
  version: number;
  at: number;
};
export type Certificate = {
  id: string;
  applicationId: string;
  completedAt: number;
  version: number;
  workflowVersion: string;
  policyVersion: string;
  departments: readonly string[];
  signedAt: number;
  mode: "fixture";
};
export type DossierFacts = {
  receipts: number;
  reports: number;
  stamps: number;
  permits: number;
  consultantAttempts: number;
  consultantFailures: number;
  inquiries: number;
  replies: number;
  archived: number;
  batches: number;
  largestBatch: number;
  reportWaits: number;
  pendingDeliveries: number;
  blockedDeliveries: number;
};
export type Dossier = {
  journey?: JourneyView | null;
  schemaVersion: 1;
  application: DeskSnapshot;
  scenario: string;
  workflowVersion: "v1" | "v2";
  capturedAt: number;
  timeline: { entries: TimelineEntry[]; total: number; truncated: boolean };
  departments: {
    id: string;
    approved: boolean | null;
    reportedAt: number | null;
    stampedAt: number | null;
  }[];
  facts: DossierFacts;
  clerk: ClerkView | null;
  certificate: Certificate | null;
  certificateUnavailable: boolean;
};
