import { RetryAfterError } from "inngest";
import type { WorkflowLedger, WorkIdentity } from "../adapters/postgres/workflow-ledger.js";

// A retry observes the same natural key. A live lease consumes no new attempt.
export async function claimWork(ledger: WorkflowLedger, identity: WorkIdentity) {
  const claim = await ledger.begin(identity);
  if (claim.state === "busy")
    throw new RetryAfterError("Work is already in progress", claim.retryAt);
  return claim;
}

export async function finishWork(ledger: WorkflowLedger, id: string, succeeded: boolean) {
  if (!(await ledger.finish(id, succeeded)))
    throw new RetryAfterError("Work lease expired before commit", "1s");
}
