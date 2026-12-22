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
  let broken = false;
  try {
    await client.query(
      mode === "snapshot" ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN",
    );
    await client.query("SELECT set_config('search_path',$1,true)", [
      `${identifier}, pg_catalog, pg_temp`,
    ]);
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
