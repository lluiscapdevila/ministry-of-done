export const defaultJourneyScenario = {
  id: "default-journey",
  version: 1,
  profile: "ministry-journey-v1",
  actions: ["request", "sign"],
  expected: {
    status: "completed",
    reports: 3,
    completions: 1,
    primitives: 12,
    queue: {
      first: "stamped",
      routine: "stamped",
      minister: "stamped",
      other: "stamped",
      lead: "minister",
    },
  },
  deadlineMs: 120000,
} as const;
