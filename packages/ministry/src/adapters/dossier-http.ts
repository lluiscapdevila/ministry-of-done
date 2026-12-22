import type { Express, Request } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { AuthenticationError } from "./http.js";
import { readCertificateView, readDossier } from "./postgres/dossier.js";
import type { Sessions } from "./postgres/sessions.js";
export function mountDossier(app: Express, sessions: Sessions, pool: Pool, schema: string) {
  async function read<T>(
    request: Request,
    project: (pool: Pool, schema: string, id: string, sessionId: string) => Promise<T>,
  ) {
    const session = await sessions.resolve(request.headers.cookie);
    if (!session) throw new AuthenticationError();
    return project(pool, schema, z.string().uuid().parse(request.params.id), session.sessionId);
  }
  app.get("/api/applications/:id/evidence", async (request, response) =>
    response.json(await read(request, readDossier)),
  );
  app.get("/api/applications/:id/certificate", async (request, response) => {
    const view = await read(request, readCertificateView);
    if (!view.certificate) {
      response.status(view.certificateUnavailable ? 503 : 409).json({
        error: view.certificateUnavailable ? "certificate_unavailable" : "certificate_not_ready",
      });
      return;
    }
    response.json(view.certificate);
  });
}
