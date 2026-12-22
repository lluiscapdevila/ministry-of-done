import { z } from "zod";

export const probeMode = z.enum([
  "memoization",
  "invoke",
  "invoke-exhausted",
  "permanent",
  "wait",
  "gap",
  "timeout",
  "sleep",
  "eval-a",
  "eval-b",
]);
export const probeData = z.object({ scenarioId: z.string().uuid(), mode: probeMode });
export type ProbeData = z.infer<typeof probeData>;

const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("trigger"), mode: probeMode }),
  z.object({ kind: z.literal("await-record"), record: z.string().min(1) }),
  z.object({ kind: z.enum(["signal", "cancel", "batch"]) }),
]);
export const scenarioSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]+$/),
  version: z.literal(1),
  seed: z.string().min(1),
  actions: z.array(action).min(1),
  timeoutMs: z.number().int().min(1000).max(60000),
  expected: z.object({
    counts: z.record(z.string(), z.number().int().nonnegative()),
    terminal: z.enum(["COMPLETED", "FAILED", "CANCELLED"]),
    steps: z
      .array(
        z.object({ name: z.string().min(1), stepOp: z.enum(["RUN", "SLEEP", "WAIT_FOR_EVENT"]) }),
      )
      .optional(),
  }),
});
export type Scenario = z.infer<typeof scenarioSchema>;

export const scenarios: Scenario[] = [
  {
    id: "memoized-effects",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "memoization" }],
    timeoutMs: 20000,
    expected: { terminal: "COMPLETED", counts: { prepared: 1, transient: 3, completed: 1 } },
  },
  {
    id: "child-retry-budget",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "invoke" }],
    timeoutMs: 20000,
    expected: { terminal: "COMPLETED", counts: { prepared: 1, consultant: 3, completed: 1 } },
  },
  {
    id: "exhausted-child",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "invoke-exhausted" }],
    timeoutMs: 20000,
    expected: { terminal: "FAILED", counts: { prepared: 1, consultant: 3, completed: 0 } },
  },
  {
    id: "permanent-rejection",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "permanent" }],
    timeoutMs: 10000,
    expected: { terminal: "FAILED", counts: { rejected: 1, completed: 0 } },
  },
  {
    id: "early-signature",
    version: 1,
    seed: "p0",
    actions: [{ kind: "signal" }, { kind: "trigger", mode: "wait" }],
    timeoutMs: 15000,
    expected: {
      terminal: "COMPLETED",
      counts: { prepared: 1, recovered: 1, completed: 1 },
      steps: [
        { name: "prepare-application", stepOp: "RUN" },
        { name: "read-signature-0", stepOp: "RUN" },
        { name: "record-recovery", stepOp: "RUN" },
        { name: "record-completion", stepOp: "RUN" },
      ],
    },
  },
  {
    id: "signature-in-gap",
    version: 1,
    seed: "p0",
    actions: [
      { kind: "trigger", mode: "gap" },
      { kind: "await-record", record: "read-empty" },
      { kind: "signal" },
    ],
    timeoutMs: 20000,
    expected: {
      terminal: "COMPLETED",
      counts: { prepared: 1, "read-empty": 1, "wake-wait": 1, recovered: 1, completed: 1 },
      steps: [
        { name: "prepare-application", stepOp: "RUN" },
        { name: "read-signature-0", stepOp: "RUN" },
        { name: "record-empty-read", stepOp: "RUN" },
        { name: "inject-listener-gap", stepOp: "SLEEP" },
        { name: "await-signature-0", stepOp: "WAIT_FOR_EVENT" },
        { name: "record-wake-0", stepOp: "RUN" },
        { name: "read-signature-1", stepOp: "RUN" },
        { name: "record-recovery", stepOp: "RUN" },
        { name: "record-completion", stepOp: "RUN" },
      ],
    },
  },
  {
    id: "wait-timeout",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "timeout" }],
    timeoutMs: 15000,
    expected: {
      terminal: "COMPLETED",
      counts: { prepared: 1, "wake-wait": 3, timedout: 1, completed: 0 },
      steps: [
        { name: "prepare-application", stepOp: "RUN" },
        { name: "read-signature-0", stepOp: "RUN" },
        { name: "await-signature-0", stepOp: "WAIT_FOR_EVENT" },
        { name: "record-wake-0", stepOp: "RUN" },
        { name: "read-signature-1", stepOp: "RUN" },
        { name: "await-signature-1", stepOp: "WAIT_FOR_EVENT" },
        { name: "record-wake-1", stepOp: "RUN" },
        { name: "read-signature-2", stepOp: "RUN" },
        { name: "await-signature-2", stepOp: "WAIT_FOR_EVENT" },
        { name: "record-wake-2", stepOp: "RUN" },
        { name: "read-final-signature", stepOp: "RUN" },
        { name: "record-timeout", stepOp: "RUN" },
      ],
    },
  },
  {
    id: "cancel-sleep",
    version: 1,
    seed: "p0",
    actions: [
      { kind: "trigger", mode: "sleep" },
      { kind: "await-record", record: "sleep-ready" },
      { kind: "cancel" },
    ],
    timeoutMs: 15000,
    expected: { terminal: "CANCELLED", counts: { prepared: 1, "sleep-ready": 1, completed: 0 } },
  },
  {
    id: "separate-batching",
    version: 1,
    seed: "p0",
    actions: [{ kind: "batch" }],
    timeoutMs: 15000,
    expected: { terminal: "COMPLETED", counts: { batch: 1 } },
  },
  {
    id: "experiment-a",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "eval-a" }],
    timeoutMs: 15000,
    expected: { terminal: "COMPLETED", counts: { prepared: 1, explanation: 1, completed: 1 } },
  },
  {
    id: "experiment-b",
    version: 1,
    seed: "p0",
    actions: [{ kind: "trigger", mode: "eval-b" }],
    timeoutMs: 15000,
    expected: { terminal: "COMPLETED", counts: { prepared: 1, explanation: 1, completed: 1 } },
  },
].map((definition) => scenarioSchema.parse(definition));

export function assertCounts(scenario: Scenario, counts: Record<string, number>) {
  for (const kind of Object.keys(counts)) {
    if (!(kind in scenario.expected.counts))
      throw new Error(`${scenario.id}: unexpected effect ${kind}`);
  }
  for (const [kind, expected] of Object.entries(scenario.expected.counts)) {
    if ((counts[kind] ?? 0) !== expected)
      throw new Error(`${scenario.id}: expected ${expected} ${kind}, got ${counts[kind] ?? 0}`);
  }
}
