import type { DeskProfile } from "../ui/scenarios.js";

type Expected = {
  description: string;
  applications: number;
  statuses: Record<string, number>;
  reports: number | { min: number; max: number };
  completions: number;
  consultantAttempts?: number;
};
type Definition = {
  id: string;
  version: 1;
  input: { profile: DeskProfile };
  faults: readonly string[];
  actions: readonly string[];
  timingOverrides: { overallMs?: number; reviewMs?: number };
  expected: Expected;
  deadlineMs: number;
};
const define = (
  id: string,
  action: string,
  description: string,
  options: Partial<Pick<Definition, "faults" | "timingOverrides">> & {
    profile?: DeskProfile;
    expected?: Partial<Expected>;
  } = {},
): Definition => ({
  id,
  version: 1,
  input: { profile: options.profile ?? "standard" },
  faults: options.faults ?? [],
  actions: [action],
  timingOverrides: options.timingOverrides ?? {},
  expected: {
    description,
    applications: 1,
    statuses: { completed: 1 },
    reports: 3,
    completions: 1,
    ...options.expected,
  },
  deadlineMs: 90000,
});
const diagnostics = { applications: 2, statuses: { completed: 2 }, reports: 6, completions: 0 };
export const departmentScenarios = [
  define(
    "browser-department-desk",
    "browser",
    "fixed profile, inquiry, reload, completion and owner isolation",
    {
      expected: {
        applications: 2,
        statuses: { rejected: 1, completed: 1 },
        reports: { min: 4, max: 6 },
      },
    },
  ),
  define("department-review", "complete", "completed once with three independent reports", {
    expected: { consultantAttempts: 1 },
  }),
  define("flaky-consultant", "complete", "three consultant attempts; unrelated effects once", {
    profile: "flaky-consultant",
    expected: { consultantAttempts: 3 },
  }),
  define("consultant-exhausted", "exhaust", "failed with at most three consultant attempts", {
    profile: "consultant-exhausted",
    expected: { statuses: { failed: 1 }, reports: 2, completions: 0, consultantAttempts: 3 },
  }),
  define("legal-rejection", "reject", "rejected; never completed", {
    profile: "legal-rejection",
    expected: { statuses: { rejected: 1 }, reports: { min: 1, max: 3 }, completions: 0 },
  }),
  define(
    "missing-report",
    "missing",
    "bounded failed join identifies legal without false recovery",
    {
      profile: "missing-report",
      expected: { statuses: { failed: 1 }, reports: 2, completions: 0 },
    },
  ),
  define(
    "resume-after-assessment",
    "restart",
    "one report/effect per department after worker crash",
    { faults: ["after-v2-assessment"] },
  ),
  define(
    "report-before-listener",
    "early-report",
    "stored reports join after missed hints and duplicate department work",
    { faults: ["before-v2-join"] },
  ),
  define("report-signal-lost", "lost-report", "stored reports join with unavailable transport", {
    faults: ["before-v2-review-wait", "lose-report-signal"],
  }),
  define(
    "overall-before-join",
    "expired-join",
    "native join wakes after overall expiry with three timely reports",
    {
      profile: "missing-report",
      faults: ["before-v2-review-wait", "lose-report-signal"],
      timingOverrides: { overallMs: 8000, reviewMs: 5000 },
      expected: { statuses: { expired: 1 }, completions: 0 },
    },
  ),
  define(
    "signature-before-listener",
    "early-signature",
    "stored signature survives an early hint",
    { faults: ["before-v2-signature-wait"] },
  ),
  define("signature-arrives", "signature", "registered native wait receives signature"),
  define(
    "withdraw-during-reflection",
    "withdraw",
    "native sleep cancelled; zero completion effects",
    { expected: { statuses: { withdrawn: 1 }, completions: 0 } },
  ),
  define(
    "already-done",
    "fail-fast",
    "one permanent rejection without retries; original effect replay succeeds",
  ),
  define(
    "stamp-contention-and-minister",
    "queue",
    "backlog, independent key, no overlap, minister first",
    { faults: ["stamp-active"], expected: diagnostics },
  ),
  define("permit-burst", "throttle", "same-key spacing; independent key admitted", {
    expected: diagnostics,
  }),
  define("impatient-applicant", "debounce", "latest inquiry once per application", {
    expected: diagnostics,
  }),
  define(
    "archive-dossier",
    "archive",
    "three-event batch, timeout flush and duplicate-safe reports",
    { expected: diagnostics },
  ),
  define("v1-in-flight-upgrade", "upgrade", "v1 resumes beside v2 intake", {
    faults: ["before-signature-wait"],
    expected: { applications: 2, statuses: { completed: 2 }, reports: 6, completions: 2 },
  }),
] as const;
export type DepartmentScenario = (typeof departmentScenarios)[number];
