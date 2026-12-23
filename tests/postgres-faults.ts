import assert from "node:assert/strict";
import { once } from "node:events";
import { connect, createServer, type Socket } from "node:net";
import type { TestContext } from "node:test";
import { createDatabasePool } from "../packages/ministry/src/adapters/postgres/connection.js";

// Intercept one test pool's loopback traffic. Never stop the shared PostgreSQL server.
export async function faultLink(t: TestContext, databaseUrl: string) {
  const url = new URL(databaseUrl);
  const port = Number(url.port || 5432);
  let current: Socket | undefined;
  const faults = { offline: false, loseNextReply: false };
  const proxy = createServer((front) => {
    if (faults.offline) return front.destroy();
    current = front;
    const back = connect(port, "127.0.0.1");
    front.on("error", () => back.destroy());
    front.on("close", () => back.destroy());
    back.on("error", () => front.destroy());
    back.on("close", () => front.destroy());
    front.pipe(back);
    back.on("data", (chunk) => {
      if (!faults.loseNextReply) return front.write(chunk);
      faults.loseNextReply = false;
      front.destroy();
    });
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const address = proxy.address();
  assert.ok(address && typeof address !== "string");
  url.hostname = "127.0.0.1";
  url.port = String(address.port);
  const pool = createDatabasePool({
    connectionString: url.href,
    max: 1,
    connectionTimeoutMillis: 2000,
  });
  t.after(async () => {
    current?.destroy();
    proxy.close();
    await pool.end();
  });
  return {
    pool,
    faults,
    disconnect() {
      assert.ok(current);
      current.destroy();
    },
  };
}
