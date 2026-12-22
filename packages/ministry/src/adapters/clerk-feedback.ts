import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import type { Explanation } from "../application/clerk-contracts.js";
import type { SessionContext } from "../application/contracts.js";
import { ClerkFeedback, type Feedback, type FeedbackStore } from "../application/feedback.js";
import { enqueueScore, explanationColumns } from "./postgres/clerk-records.js";
import { inTransaction } from "./postgres/connection.js";
import { ministryTransaction } from "./postgres/store.js";

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
export const feedbackBody = z.strictObject({
  commandId: uuid,
  explanationId: uuid,
  rating: z.number().int().min(1).max(5),
});
export function createFeedback(pool: Pool, schema: string) {
  const store: FeedbackStore = {
    transaction: (work) =>
      inTransaction(pool, schema, (client) =>
        work({
          ...ministryTransaction(client, true),
          explanation: async (id, applicationId) =>
            (
              await client.query<Explanation>(
                `SELECT ${explanationColumns} FROM clerk_explanations WHERE id=$1 AND application_id=$2 FOR UPDATE`,
                [id, applicationId],
              )
            ).rows[0],
          feedback: async (explanationId) =>
            (
              await client.query<Feedback>(
                `SELECT id,explanation_id AS "explanationId",rating FROM clerk_feedback WHERE explanation_id=$1`,
                [explanationId],
              )
            ).rows[0],
          insertFeedback: async (feedback) => {
            await client.query(
              "INSERT INTO clerk_feedback(id,explanation_id,rating) VALUES($1,$2,$3)",
              [feedback.id, feedback.explanationId, feedback.rating],
            );
          },
          enqueueFeedback: (explanation, receiptId, rating) =>
            enqueueScore(client, explanation, receiptId, "clarity", (rating - 1) / 4),
        }),
      ),
  };
  const service = new ClerkFeedback(store, {
    newId: randomUUID,
    digest: (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex"),
  });
  return (session: SessionContext, applicationId: unknown, body: unknown) =>
    service.execute(session, {
      kind: "feedback",
      applicationId: uuid.parse(applicationId),
      ...feedbackBody.parse(body),
    });
}
