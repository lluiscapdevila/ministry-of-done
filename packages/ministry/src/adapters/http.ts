import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { CommandError, type CommandResult, type SessionContext } from "../application/contracts.js";
import { deskProfiles } from "../ui/scenarios.js";
import type { CommandApi } from "./commands.js";
import { project } from "./desk-projection.js";
import type { Sessions } from "./postgres/sessions.js";

const requestBody = z.strictObject({
  commandId: z.string().uuid(),
  scenario: z.enum(deskProfiles),
});
const mutationBody = z.strictObject({ commandId: z.string().uuid() });
function sendResult(response: Response, result: CommandResult, status: number) {
  response
    .status(result.receipt.outcome === "accepted" ? status : 409)
    .json({ receipt: result.receipt, application: project(result.application) });
}
export function browserBoundary(origin: string) {
  const expected = new URL(origin);
  return (request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "no-store");
    if (request.headers.host !== expected.host) {
      response.status(403).json({ error: "invalid_host" });
      return;
    }
    if (
      !["GET", "HEAD"].includes(request.method) &&
      (request.headers.origin !== origin ||
        request.headers["sec-fetch-site"] === "cross-site" ||
        !request.is("application/json"))
    ) {
      response.status(403).json({ error: "same_origin_required" });
      return;
    }
    next();
  };
}
export async function requireSession(
  sessions: Sessions,
  request: Request,
): Promise<SessionContext> {
  const session = await sessions.resolve(request.headers.cookie);
  if (!session) throw new AuthenticationError();
  return session;
}
export function mountCommands(app: Express, api: CommandApi, sessions: Sessions) {
  app.post("/api/session", async (request, response) => {
    z.strictObject({}).parse(request.body);
    const current = await sessions.resolve(request.headers.cookie);
    if (current) {
      response.json({ created: false });
      return;
    }
    response.setHeader("Set-Cookie", await sessions.issue());
    response.status(201).json({ created: true });
  });
  app.get("/api/session", async (request, response) => {
    await requireSession(sessions, request);
    response.json({ authenticated: true });
  });
  app.post("/api/applications", async (request, response) => {
    const session = await requireSession(sessions, request);
    const body = requestBody.parse(request.body);
    sendResult(response, await api.execute(session, { ...body, kind: "request" }), 202);
  });
  app.get("/api/applications/:id", async (request, response) => {
    response.json(
      project(await api.snapshot(await requireSession(sessions, request), request.params.id)),
    );
  });
  for (const [path, kind] of [
    ["signature", "sign"],
    ["withdrawal", "withdraw"],
    ["inquiries", "inquire"],
  ] as const)
    app.post(`/api/applications/:id/${path}`, async (request, response) => {
      const session = await requireSession(sessions, request);
      const body = mutationBody.parse(request.body);
      sendResult(
        response,
        await api.execute(session, { ...body, kind, applicationId: request.params.id }),
        200,
      );
    });
}
class AuthenticationError extends Error {}
export function httpError(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
) {
  if (error instanceof AuthenticationError) {
    response.status(401).json({ error: "session_required" });
    return;
  }
  if (error instanceof z.ZodError) {
    response.status(400).json({ error: "invalid_input" });
    return;
  }
  if (error instanceof CommandError) {
    const statuses = {
      not_found: 404,
      command_conflict: 409,
      version_conflict: 409,
      invalid_input: 400,
      limit_exhausted: 429,
      intake_unavailable: 503,
    };
    response.status(statuses[error.code]).json({ error: error.code });
    return;
  }
  const status = error && typeof error === "object" && "status" in error ? error.status : 503;
  if (status === 413) response.status(413).json({ error: "body_too_large" });
  else if (status === 400) response.status(400).json({ error: "invalid_json" });
  else response.status(503).json({ error: "temporarily_unavailable" });
}
