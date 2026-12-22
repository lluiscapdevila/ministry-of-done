export type ClerkView = {
  id: string | null;
  status: "pending" | "ready" | "failed";
  variant: string;
  mode: "fixture";
  text: string | null;
  failure: string | null;
  attributed: boolean;
  attributionFailed: boolean;
  failedScores: number;
  rating: number | null;
  acceptedScores: number;
  acceptedObjectiveScores?: number;
  objectiveValues?: Partial<Record<"schema-valid" | "concise", number>> | null;
};
