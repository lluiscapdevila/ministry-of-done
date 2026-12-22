export type DeskSnapshot = {
  id: string;
  status: string;
  version: number;
  requiredDepartments: readonly string[];
  reports: readonly { department: string; approved: boolean }[];
  signatureRecorded: boolean;
  overallDueAt: number;
  signatureDueAt: number | null;
  reflectionDueAt: number | null;
};
export type DeskReceipt = { id: string; outcome: string; applicationVersion: number };
export type DeskResult = { receipt: DeskReceipt; application: DeskSnapshot };
export const standardDeskScenario = Object.freeze({
  id: "standard" as const,
  version: 1,
  actions: ["request", "sign"] as const,
  expected: { status: "completed", reports: 3, completions: 1 },
  deadlineMs: 60000,
});
