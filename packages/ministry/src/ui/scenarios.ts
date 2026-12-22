// Versioned, fixed inputs shared by the desk, local demonstration CLI and CI.
export const deskProfiles = [
  "ministry-journey-v1",
  "standard",
  "flaky-consultant",
  "consultant-exhausted",
  "legal-rejection",
  "missing-report",
] as const;
export type DeskProfile = (typeof deskProfiles)[number];
export const profiles = {
  "ministry-journey-v1": {
    label: "The complete Ministry journey",
    consultantFailures: 2,
    rejectLegal: false,
    omitLegal: false,
  },
  standard: {
    label: "Department review",
    consultantFailures: 0,
    rejectLegal: false,
    omitLegal: false,
  },
  "flaky-consultant": {
    label: "Flaky consultant",
    consultantFailures: 2,
    rejectLegal: false,
    omitLegal: false,
  },
  "consultant-exhausted": {
    label: "Consultant gives up",
    consultantFailures: 3,
    rejectLegal: false,
    omitLegal: false,
  },
  "legal-rejection": {
    label: "Legal says no",
    consultantFailures: 0,
    rejectLegal: true,
    omitLegal: false,
  },
  "missing-report": {
    label: "The missing report",
    consultantFailures: 0,
    rejectLegal: false,
    omitLegal: true,
  },
} as const;
export function profile(id: string) {
  if (!Object.hasOwn(profiles, id)) throw new Error("Unknown fixed desk profile");
  return profiles[id as DeskProfile];
}
