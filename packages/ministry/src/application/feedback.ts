import type { Explanation } from "./clerk-contracts.js";
import {
  type CommandDependencies,
  CommandError,
  type MinistryTransaction,
  type ReceiptIdentity,
  type SessionContext,
} from "./contracts.js";

export type FeedbackCommand = {
  kind: "feedback";
  commandId: string;
  applicationId: string;
  explanationId: string;
  rating: number;
};
export type Feedback = { id: string; explanationId: string; rating: number };
export interface FeedbackTransaction extends MinistryTransaction {
  explanation(id: string, applicationId: string): Promise<Explanation | undefined>;
  feedback(explanationId: string): Promise<Feedback | undefined>;
  insertFeedback(feedback: Feedback): Promise<void>;
  enqueueFeedback(explanation: Explanation, receiptId: string, rating: number): Promise<void>;
}
export interface FeedbackStore {
  transaction<T>(work: (tx: FeedbackTransaction) => Promise<T>): Promise<T>;
}
export class ClerkFeedback {
  constructor(
    private readonly store: FeedbackStore,
    private readonly dependencies: Pick<CommandDependencies, "newId" | "digest">,
  ) {}
  execute(session: SessionContext, command: FeedbackCommand) {
    const identity: ReceiptIdentity = {
      kind: "command",
      sessionId: session.sessionId,
      commandId: command.commandId,
    };
    const digest = this.dependencies.digest(command);
    return this.store.transaction(async (tx) => {
      if (!(await tx.lockSession(session.sessionId))) throw new CommandError("not_found");
      const application = await tx.lockApplication(command.applicationId, session.sessionId);
      if (!application) throw new CommandError("not_found");
      const prior = await tx.findReceipt(identity);
      if (prior && prior.digest !== digest) throw new CommandError("command_conflict");
      const explanation = await tx.explanation(command.explanationId, application.id);
      if (!explanation) throw new CommandError("not_found");
      const previous = await tx.feedback(explanation.id);
      if (prior) return { receipt: prior.receipt, application, feedback: previous };
      if (explanation.status !== "ready" || !explanation.experimentRef)
        throw new CommandError("invalid_input");
      if (previous && previous.rating !== command.rating)
        throw new CommandError("command_conflict");
      await tx.admitCommand(session.sessionId);
      const receipt = {
        id: this.dependencies.newId(),
        applicationId: application.id,
        operation: "feedback",
        outcome: "accepted" as const,
        status: application.status,
        applicationVersion: application.version,
        recordedAt: await tx.now(),
      };
      const feedback = previous ?? {
        id: this.dependencies.newId(),
        explanationId: explanation.id,
        rating: command.rating,
      };
      await tx.record({
        identity,
        digest,
        receipt,
        previousStatus: application.status,
        effect: previous ? "feedback_replayed" : "feedback_recorded",
      });
      if (!previous) {
        await tx.insertFeedback(feedback);
        await tx.enqueueFeedback(explanation, receipt.id, command.rating);
      }
      return { receipt, application, feedback };
    });
  }
}
