import type { Express, Request } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { createFeedback } from "./clerk-feedback.js";
import { project } from "./desk-projection.js";
import { AuthenticationError } from "./http.js";
import { databaseNow, readOwnedSnapshot } from "./postgres/application-read.js";
import { readClerkView } from "./postgres/clerk-view.js";
import type { Sessions } from "./postgres/sessions.js";

export function mountClerks(app: Express, sessions: Sessions, pool: Pool, schema: string) {
  const feedback = createFeedback(pool, schema);
  async function owner(request: Request) {
    const session = await sessions.resolve(request.headers.cookie);
    if (!session) throw new AuthenticationError();
    return session;
  }
  app.get("/api/applications/:id/clerk", async (request, response) => {
    const session = await owner(request);
    const view = await readOwnedSnapshot(
      pool,
      schema,
      z.string().uuid().parse(request.params.id),
      session.sessionId,
      async (client, application) => readClerkView(client, application, await databaseNow(client)),
    );
    response.json(view);
  });
  app.post("/api/applications/:id/feedback", async (request, response) => {
    const result = await feedback(
      await owner(request),
      z.string().uuid().parse(request.params.id),
      request.body,
    );
    response.json({ ...result, application: project(result.application) });
  });
}
