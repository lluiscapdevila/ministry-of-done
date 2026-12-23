import {
  type Action,
  type Application,
  type Decision,
  requestApplication,
} from "../domain/model.js";
import { transition } from "../domain/transitions.js";
import {
  type AuditWrite,
  type CommandDependencies,
  CommandError,
  type CommandResult,
  type EffectContext,
  type MinistryStore,
  type MinistryTransaction,
  type ReceiptIdentity,
  type SessionContext,
} from "./contracts.js";

export type VisitorCommand =
  | { kind: "request"; commandId: string; scenario: string }
  | { kind: "sign" | "withdraw" | "inquire"; commandId: string; applicationId: string };
export type WorkerAction =
  | Exclude<Action, { kind: "sign" | "withdraw" | "fail" }>
  | (Extract<Action, { kind: "fail" }> & { triggerReceiptId?: string | undefined });

export class MinistryCommands {
  constructor(
    private readonly store: MinistryStore,
    private readonly dependencies: CommandDependencies,
  ) {}

  async createSession(): Promise<SessionContext> {
    const sessionId = this.dependencies.newId();
    await this.store.createSession(sessionId);
    return { sessionId };
  }

  async snapshot(session: SessionContext, applicationId: string): Promise<Application> {
    const application = await this.store.readApplication(applicationId, session.sessionId);
    if (!application) throw new CommandError("not_found");
    return application;
  }

  async execute(session: SessionContext, command: VisitorCommand): Promise<CommandResult> {
    const identity: ReceiptIdentity = {
      kind: "command",
      sessionId: session.sessionId,
      commandId: command.commandId,
    };
    const digest = this.dependencies.digest(command);
    return this.store.transaction(async (tx) => {
      if (!(await tx.lockSession(session.sessionId))) throw new CommandError("not_found");
      const application =
        command.kind === "request"
          ? undefined
          : await this.requireApplication(tx, command.applicationId, session.sessionId);
      const previous = await this.replay(tx, identity, digest, application, session.sessionId);
      if (previous) return previous;
      await tx.admitCommand(session.sessionId);
      const now = await tx.now();
      if (command.kind === "request") {
        const created = requestApplication(
          this.dependencies.newId(),
          session.sessionId,
          now,
          this.dependencies.requestSettings(command.scenario),
        );
        await tx.insertApplication(created);
        return this.record(
          tx,
          identity,
          digest,
          command.kind,
          null,
          { application: created, outcome: "accepted", effect: "requested" },
          now,
        );
      }
      if (!application) throw new CommandError("not_found");
      if (command.kind === "inquire") {
        if (application.workflowVersion !== "v2") throw new CommandError("invalid_input");
        return this.record(
          tx,
          identity,
          digest,
          "inquire",
          application.status,
          { application, outcome: "accepted", effect: "inquiry_requested" },
          now,
        );
      }
      const action: Action =
        command.kind === "sign"
          ? { kind: "sign", sessionId: session.sessionId }
          : { kind: "withdraw" };
      const decision = transition(application, action, now);
      await tx.saveApplication(application, decision);
      return this.record(tx, identity, digest, command.kind, application.status, decision, now);
    });
  }

  async perform(context: EffectContext, action: WorkerAction): Promise<CommandResult> {
    const identity: ReceiptIdentity = {
      kind: "effect",
      ...context,
      departmentId: action.kind === "record_report" ? action.department : "",
    };
    const digest = this.dependencies.digest({ context, action });
    return this.store.transaction(async (tx) => {
      const application = await this.requireApplication(tx, context.applicationId);
      if (application.workflowVersion !== context.workflowVersion)
        throw new CommandError("version_conflict");
      // Older workflow failures were stored without a trigger. Accept only that exact
      // receipt on replay. Never retry a write without the recovery guard.
      const legacy =
        action.kind === "fail" && action.triggerReceiptId && action.reason === "workflow_failed"
          ? () =>
              this.dependencies.digest({ context, action: { kind: "fail", reason: action.reason } })
          : undefined;
      const previous = await this.replay(tx, identity, digest, application, undefined, legacy);
      if (previous) return previous;
      const now = await tx.now();
      // Recovery takes the same application lock before recording its new trigger.
      const superseded =
        action.kind === "fail" &&
        action.triggerReceiptId !== undefined &&
        action.triggerReceiptId !== (await tx.currentTrigger(application.id));
      const decision: Decision = superseded
        ? { application, outcome: "invalid_state" }
        : transition(application, action, now);
      await tx.saveApplication(application, decision);
      return this.record(tx, identity, digest, action.kind, application.status, decision, now);
    });
  }

  async inspect(context: Pick<EffectContext, "applicationId" | "workflowVersion">) {
    return this.store.transaction(async (tx) => {
      const application = await this.requireApplication(tx, context.applicationId);
      if (application.workflowVersion !== context.workflowVersion)
        throw new CommandError("version_conflict");
      return { application, now: await tx.now() };
    });
  }

  private async requireApplication(
    tx: MinistryTransaction,
    id: string,
    sessionId?: string,
  ): Promise<Application> {
    const application = await tx.lockApplication(id, sessionId);
    if (!application) throw new CommandError("not_found");
    return application;
  }

  private async replay(
    tx: MinistryTransaction,
    identity: ReceiptIdentity,
    digest: string,
    locked?: Application,
    sessionId?: string,
    legacyDigest?: () => string,
  ): Promise<CommandResult | undefined> {
    const stored = await tx.findReceipt(identity);
    if (!stored) return undefined;
    if (stored.digest !== digest && stored.digest !== legacyDigest?.())
      throw new CommandError("command_conflict");
    const application =
      locked?.id === stored.receipt.applicationId
        ? locked
        : await this.requireApplication(tx, stored.receipt.applicationId, sessionId);
    return { receipt: stored.receipt, application };
  }

  private async record(
    tx: MinistryTransaction,
    identity: ReceiptIdentity,
    digest: string,
    operation: string,
    previousStatus: Application["status"] | null,
    decision: Decision,
    now: number,
  ): Promise<CommandResult> {
    const receipt = {
      id: this.dependencies.newId(),
      applicationId: decision.application.id,
      operation,
      outcome: decision.outcome,
      status: decision.application.status,
      applicationVersion: decision.application.version,
      recordedAt: now,
    };
    const write: AuditWrite = {
      identity,
      digest,
      receipt,
      previousStatus,
      effect: decision.effect,
    };
    await tx.record(write);
    return { receipt, application: decision.application };
  }
}
