import { Pool, type PoolClient, type PoolConfig } from "pg";

type Phase = "begin" | "work" | "commit" | "rollback";
type LossPhase = Phase | "idle" | "acquire";
const unavailable = new WeakMap<Pool, LossPhase>();

function reportLoss(pool: Pool, phase: LossPhase) {
  // Avoid a log per poll while the pool cannot open a connection.
  if (phase === "acquire" && unavailable.get(pool) === phase) return;
  unavailable.set(pool, phase);
  console.error(JSON.stringify({ component: "database", status: "unavailable", phase }));
}

export function createDatabasePool(config: PoolConfig) {
  const pool = new Pool(config);
  pool.on("error", () => reportLoss(pool, "idle"));
  return pool;
}

export function schemaName(schema: string): string {
  if (!/^(ministry|p[12]_[a-f0-9]{32})$/.test(schema)) throw new Error("Invalid Ministry schema");
  return `"${schema}"`;
}
export async function inTransaction<T>(
  pool: Pool,
  schema: string,
  work: (client: PoolClient) => Promise<T>,
  mode: "write" | "snapshot" = "write",
): Promise<T> {
  const identifier = schemaName(schema);
  const client = await pool.connect().catch((error: unknown) => {
    reportLoss(pool, "acquire");
    throw error;
  });
  let phase: Phase = "begin";
  // pg-pool removes its idle error listener while this client is checked out.
  let disconnected: Error | undefined;
  const onError = (error: Error) => {
    if (!disconnected) reportLoss(pool, phase);
    disconnected ??= error;
  };
  client.on("error", onError);
  let rollbackFailed = false;
  try {
    await client.query(
      mode === "snapshot" ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN",
    );
    await client.query(
      `SELECT set_config('search_path',$1,true),
              set_config('lock_timeout','5s',true),
              set_config('statement_timeout','10s',true)`,
      [`${identifier}, pg_catalog, pg_temp`],
    );
    if (disconnected) throw disconnected;
    phase = "work";
    const result = await work(client);
    if (disconnected) throw disconnected;
    phase = "commit";
    await client.query("COMMIT");
    if (!disconnected && unavailable.delete(pool))
      console.log(JSON.stringify({ component: "database", status: "recovered" }));
    return result;
  } catch (error) {
    if (!disconnected) {
      try {
        phase = "rollback";
        await client.query("ROLLBACK");
      } catch {
        rollbackFailed = true;
        console.error(JSON.stringify({ component: "database", status: "rollback_failed" }));
      }
    }
    throw error;
  } finally {
    client.off("error", onError);
    client.release(Boolean(disconnected) || rollbackFailed);
  }
}
