import type {
  Application,
  Decision,
  Effect,
  Outcome,
  RequestSettings,
  Status,
  WorkflowVersion,
} from "../domain/model.js";

// The HTTP adapter must derive this context from a server-issued credential (P2).
// It is never part of a visitor's mutation body.
export type SessionContext = { sessionId: string };
export type Receipt = {
  id: string;
  applicationId: string;
  operation: string;
  outcome: Outcome;
  status: Status;
  applicationVersion: number;
  recordedAt: number;
};
export type CommandResult = { receipt: Receipt; application: Application };
export type ReceiptIdentity =
  | { kind: "command"; sessionId: string; commandId: string }
  | {
      kind: "effect";
      applicationId: string;
      workflowVersion: WorkflowVersion;
      effectName: string;
      departmentId: string;
    };
export type StoredReceipt = { digest: string; receipt: Receipt };
export type EffectContext = {
  applicationId: string;
  workflowVersion: WorkflowVersion;
  effectName: string;
};
export class CommandError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "command_conflict"
      | "version_conflict"
      | "invalid_input"
      | "limit_exhausted"
      | "intake_unavailable",
  ) {
    super(code);
    this.name = "CommandError";
  }
}
export type AuditWrite = {
  identity: ReceiptIdentity;
  digest: string;
  receipt: Receipt;
  previousStatus: Status | null;
  effect?: Effect;
};
export interface MinistryTransaction {
  now(): Promise<number>;
  lockSession(id: string): Promise<boolean>;
  lockApplication(id: string, sessionId?: string): Promise<Application | undefined>;
  currentTrigger(applicationId: string): Promise<string | undefined>;
  findReceipt(identity: ReceiptIdentity): Promise<StoredReceipt | undefined>;
  admitCommand(sessionId: string): Promise<void>;
  insertApplication(application: Application): Promise<void>;
  saveApplication(previous: Application, decision: Decision): Promise<void>;
  record(write: AuditWrite): Promise<void>;
}
export interface MinistryStore {
  transaction<T>(work: (transaction: MinistryTransaction) => Promise<T>): Promise<T>;
  createSession(id: string): Promise<void>;
  readApplication(id: string, sessionId: string): Promise<Application | undefined>;
}
export type CommandDependencies = {
  newId(): string;
  digest(value: unknown): string;
  requestSettings(scenario: string): RequestSettings;
};
