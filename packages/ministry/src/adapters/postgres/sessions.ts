import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { CommandError, type SessionContext } from "../../application/contracts.js";
import { admissionLimits, lockAdmission } from "./admission.js";
import { inTransaction } from "./connection.js";

export const sessionCookie = "__Host-ministry";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
export class Sessions {
  constructor(
    private readonly pool: Pool,
    private readonly schema: string,
  ) {}
  async resolve(cookie: string | undefined): Promise<SessionContext | undefined> {
    if (!cookie || cookie.length > 2048) return undefined;
    const matches = cookie
      .split(";")
      .map((part) => part.trim())
      .filter((part) => part.startsWith(`${sessionCookie}=`));
    if (matches.length !== 1) return undefined;
    const token = matches[0]?.slice(sessionCookie.length + 1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined;
    return inTransaction(this.pool, this.schema, async (client) => {
      const { rows } = await client.query<{ session_id: string }>(
        "SELECT session_id FROM session_credentials WHERE credential_hash=$1 AND expires_at>clock_timestamp()",
        [hash(token)],
      );
      return rows[0] ? { sessionId: rows[0].session_id } : undefined;
    });
  }
  async issue(): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await inTransaction(this.pool, this.schema, async (client) => {
      await lockAdmission(client);
      const { rows } = await client.query<{ recent: number; live: number }>(
        `SELECT
        (SELECT count(*)::int FROM (SELECT 1 FROM sessions WHERE created_at>statement_timestamp()-interval '1 minute' LIMIT $1) recent) AS recent,
        (SELECT count(*)::int FROM (SELECT 1 FROM session_credentials WHERE expires_at>statement_timestamp() LIMIT $2) live) AS live`,
        [admissionLimits.sessionsPerMinute, admissionLimits.liveSessions],
      );
      if (
        !rows[0] ||
        rows[0].recent >= admissionLimits.sessionsPerMinute ||
        rows[0].live >= admissionLimits.liveSessions
      )
        throw new CommandError("limit_exhausted");
      const id = randomUUID();
      await client.query("INSERT INTO sessions(id) VALUES($1)", [id]);
      await client.query(
        "INSERT INTO session_credentials(session_id,credential_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '1 hour')",
        [id, hash(token)],
      );
    });
    return `${sessionCookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600`;
  }
}
