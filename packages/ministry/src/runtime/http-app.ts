import express, { type Express } from "express";
import { serve } from "inngest/express";
import { mountClerks } from "../adapters/clerk-http.js";
import { mountDossier } from "../adapters/dossier-http.js";
import { browserBoundary, httpError, mountCommands } from "../adapters/http.js";
import { browserModule, sourceAsset } from "./paths.js";
import type { Services } from "./services.js";
export type HttpOptions = {
  origin: string;
  localServe?: boolean;
  execution: "local" | "cloud";
  revision: string;
  workerReady: () => boolean;
  draining: () => boolean;
  accepting: () => boolean;
};
export function createHttpApp(services: Services, options: HttpOptions): Express {
  const { api, sessions, pool, outbox, client, functions, schema } = services;
  const app = express();
  app.disable("x-powered-by");
  app.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  // Local Serve is internal: browser-originated SDK requests are rejected.
  if (options.execution === "local" && options.localServe !== false)
    app.use(
      "/api/inngest",
      (request, response, next) => {
        if (request.headers.origin || request.headers["sec-fetch-site"]) {
          response.status(403).end();
          return;
        }
        next();
      },
      express.json({ limit: "64kb" }),
      serve({ client, functions }),
    );
  app.get("/healthz", (_request, response) =>
    response.json({
      phase: "P6",
      mode: "fixture",
      execution: options.execution,
      revision: options.revision,
    }),
  );
  app.get("/readyz", async (_request, response) => {
    try {
      const health = await outbox.health();
      const workerReady = options.workerReady();
      const ready =
        workerReady &&
        !options.draining() &&
        services.jobs.every((job) => job.healthy) &&
        health.blocked + health.stalled + health.recovery_blocked === 0;
      response.status(ready ? 200 : 503).json({
        ...health,
        revision: options.revision,
        workerReady,
        draining: options.draining(),
        accepting: options.accepting(),
      });
    } catch {
      response.status(503).json({ error: "dependencies_unavailable" });
    }
  });
  app.use(browserBoundary(options.origin), express.json({ limit: "8kb" }));
  app.get("/", (_request, response) => response.sendFile(sourceAsset("desk.html")));
  app.get("/assets/desk.css", (_request, response) => response.sendFile(sourceAsset("desk.css")));
  app.get("/assets/ministry.svg", (_request, response) =>
    response.sendFile(sourceAsset("ministry.svg")),
  );
  for (const name of [
    "client",
    "contracts",
    "scenarios",
    "polling",
    "navigation",
    "paper-model",
    "journey-model",
    "journey-view",
    "journey-contracts",
    "game",
    "game-model",
    "primitives",
    "clerk",
    "clerk-contracts",
    "dom",
    "pending",
    "evidence",
    "desk-view",
    "dossier-contracts",
  ])
    app.get(`/assets/${name}.js`, (_request, response) => response.sendFile(browserModule(name)));
  mountClerks(app, sessions, pool, schema);
  mountDossier(app, sessions, pool, schema);
  mountCommands(app, api, sessions);
  app.use((_request, response) => response.status(404).json({ error: "not_found" }));
  app.use(httpError);

  return app;
}
