import type { Pool, PoolClient } from "pg";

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
  const client = await pool.connect();
  // pg-pool removes its idle error listener while this client is checked out.
  let disconnected: Error | undefined;
  const onError = (error: Error) => {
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
    const result = await work(client);
    if (disconnected) throw disconnected;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    if (!disconnected) {
      try {
        await client.query("ROLLBACK");
      } catch {
        rollbackFailed = true;
      }
    }
    throw error;
  } finally {
    client.off("error", onError);
    client.release(Boolean(disconnected) || rollbackFailed);
  }
}
