import type { Pool } from "pg";
import { BackgroundJob } from "../adapters/background-job.js";
import { fixtureClerk, validateClerkOutput } from "../adapters/clerks/fixture.js";
import { createCommands } from "../adapters/commands.js";
import { OutboxRelay } from "../adapters/outbox-relay.js";
import { PostgresClerks } from "../adapters/postgres/clerks.js";
import { JourneyLog } from "../adapters/postgres/journey.js";
import { Outbox } from "../adapters/postgres/outbox.js";
import { Recovery } from "../adapters/postgres/recovery.js";
import { Sessions } from "../adapters/postgres/sessions.js";
import { PostgresMinistryStore } from "../adapters/postgres/store.js";
import { WorkflowLedger } from "../adapters/postgres/workflow-ledger.js";
import { ClerkService } from "../application/clerks.js";
import { clerkHooks } from "../testing/clerk-hooks.js";
import { DeskHooks } from "../testing/desk-hooks.js";
import { createApplicationFunctions, signalSchema } from "../workflows/application.js";
import { createApplicationV2 } from "../workflows/application-v2.js";
import { clerkScoreSchema, createClerkFunctions } from "../workflows/clerks.js";
import { inquirySchema, reportSchema, v2SignalSchema } from "../workflows/contracts.js";
import { createControls } from "../workflows/controls.js";
import { createDepartments } from "../workflows/departments.js";
import type { createDeskClient } from "../workflows/desk-client.js";
import { createJourney } from "../workflows/journey.js";

export function createServices(
  pool: Pool,
  options: {
    schema: string;
    workflowVersion?: "v1" | "v2";
    client: ReturnType<typeof createDeskClient>;
    hookDirectory?: string;
    accepting?: () => boolean;
  },
) {
  const api = createCommands(
    new PostgresMinistryStore(pool, options.schema, {
      admission: "required",
      accepting: options.accepting,
    }),
    options.workflowVersion ?? "v2",
  );
  const ledger = new WorkflowLedger(pool, options.schema);
  const sessions = new Sessions(pool, options.schema);
  const outbox = new Outbox(pool, options.schema);
  const recovery = new Recovery(pool, options.schema, api);
  const hooks = new DeskHooks(options.hookDirectory);
  const client = options.client;
  const relay = new OutboxRelay(outbox, async (message) => {
    const schema = message.topic.startsWith("ministry/clerk.score.")
      ? clerkScoreSchema
      : message.topic === "ministry/v2.report.recorded"
        ? reportSchema
        : message.topic === "ministry/v2.inquiry.requested"
          ? inquirySchema
          : message.topic.startsWith("ministry/v2.")
            ? v2SignalSchema
            : signalSchema;
    const data = schema.parse(message.payload);
    await hooks.beforePublish(data.applicationId, message.topic);
    const result = await client.send({ id: message.id, name: message.topic, data });
    if (!result.ids.length) throw new Error("Event acceptance missing");
    await hooks.afterPublish(message.id, message.topic);
  });
  const clerks = new PostgresClerks(pool, options.schema);
  const clerkService = new ClerkService(
    clerks,
    fixtureClerk(async (id) => (await clerks.load(id)).fixture),
    validateClerkOutput,
  );
  const controls = createControls(client, ledger, api, hooks);
  const journey = createJourney(
    client,
    api,
    ledger,
    new JourneyLog(pool, options.schema),
    recovery,
  );
  const functions = [
    ...createApplicationFunctions(client, api, recovery, hooks),
    createApplicationV2(client, api, recovery, ledger, hooks),
    ...createDepartments(client, ledger, api, controls, hooks),
    ...controls.functions,
    ...journey.functions,
    ...createClerkFunctions(
      client,
      clerks,
      clerkService,
      clerkHooks(options.hookDirectory, hooks),
      journey.observer,
    ),
  ];
  const jobs = [
    new BackgroundJob("clerks", () => clerks.expire(), 2000),
    new BackgroundJob("outbox", () => relay.tick(), 250),
    new BackgroundJob("recovery", () => recovery.tick(), 2000),
  ];
  return { pool, schema: options.schema, api, sessions, outbox, client, functions, jobs };
}
export type Services = ReturnType<typeof createServices>;
