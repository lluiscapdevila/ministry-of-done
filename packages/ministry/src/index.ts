import { readFile } from "node:fs/promises";
import express from "express";
import { serve } from "inngest/express";
import { readLocalConfig } from "./config.js";
import { sourceAsset } from "./runtime/paths.js";
import { createProbeFunctions } from "./testing/probe-functions.js";
import { ProbeStore } from "./testing/probe-store.js";
import { createLocalClient } from "./workflows/client.js";

const config = readLocalConfig(process.env);
const store = new ProbeStore(config.MINISTRY_DATABASE_URL, config.MINISTRY_SCHEMA);
await store.initialize();
const client = createLocalClient(config);
const functions = createProbeFunctions(client, store);
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
app.use((_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});
app.get("/healthz", (_request, response) =>
  response.json({ phase: "P0", mode: "local", cloud: "deferred", functions: functions.length }),
);
app.get("/", async (_request, response) => {
  response.type("html").send(await readFile(sourceAsset("index.html"), "utf8"));
});
app.use("/api/inngest", serve({ client, functions }));
const server = app.listen(config.MINISTRY_PORT, "127.0.0.1", () =>
  console.log(`P0 workbench: http://127.0.0.1:${config.MINISTRY_PORT}`),
);
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await store.close();
}
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    void shutdown().catch(() => {
      process.exitCode = 1;
    });
  });
