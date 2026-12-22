import type { Pool, PoolClient } from "pg";
import { CommandError } from "../../application/contracts.js";
import type { Application } from "../../domain/model.js";
import { inTransaction } from "./connection.js";
import { readApplication } from "./records.js";

// Authorization and projection share one read-only database snapshot.
export function readOwnedSnapshot<T>(
  pool: Pool,
  schema: string,
  id: string,
  sessionId: string,
  project: (client: PoolClient, application: Application) => Promise<T>,
): Promise<T> {
  return inTransaction(
    pool,
    schema,
    async (client) => {
      const application = await readApplication(client, id, sessionId);
      if (!application) throw new CommandError("not_found");
      return project(client, application);
    },
    "snapshot",
  );
}

export async function databaseNow(client: PoolClient): Promise<number> {
  const now = (
    await client.query<{ now: number }>(
      "SELECT floor(extract(epoch FROM clock_timestamp())*1000)::float8 AS now",
    )
  ).rows[0]?.now;
  if (now === undefined) throw new Error("Missing database clock");
  return now;
}
