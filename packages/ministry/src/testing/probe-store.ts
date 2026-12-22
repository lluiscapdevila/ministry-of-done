import { Pool } from "pg";

export type ProbeRecord = { sequence: number; scenario: string; kind: string; value: unknown };

// This disposable ledger measures SDK behavior; it is not the application state model.
export class ProbeStore {
  private readonly pool: Pool;
  private readonly schema: string;

  constructor(databaseUrl: string, schema: string) {
    if (!/^p0_[a-z0-9_]+$/.test(schema)) throw new Error("Invalid probe namespace");
    this.schema = schema;
    this.pool = new Pool({ connectionString: databaseUrl, max: 4, connectionTimeoutMillis: 3000 });
  }

  async initialize() {
    await this.pool.query(`CREATE SCHEMA IF NOT EXISTS "${this.schema}"`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS "${this.schema}".ledger (
      sequence integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      scenario text NOT NULL, kind text NOT NULL, value jsonb NOT NULL)`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS "${this.schema}".counters (
      scenario text NOT NULL, kind text NOT NULL, value integer NOT NULL,
      PRIMARY KEY (scenario, kind))`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS "${this.schema}".signals (
      scenario text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  }

  async record(scenario: string, kind: string, value: unknown = null) {
    await this.pool.query(
      `INSERT INTO "${this.schema}".ledger (scenario, kind, value) VALUES ($1,$2,$3)`,
      [scenario, kind, JSON.stringify(value)],
    );
  }

  async attempt(scenario: string, kind: string): Promise<number> {
    const result = await this.pool.query<{ value: number }>(
      `INSERT INTO "${this.schema}".counters AS c (scenario,kind,value)
      VALUES ($1,$2,1) ON CONFLICT (scenario,kind) DO UPDATE SET value=c.value+1 RETURNING value`,
      [scenario, kind],
    );
    const value = result.rows[0]?.value;
    if (value === undefined) throw new Error("Missing attempt counter");
    await this.record(scenario, kind, value);
    return value;
  }

  async signal(scenario: string) {
    await this.pool.query(
      `INSERT INTO "${this.schema}".signals (scenario) VALUES ($1) ON CONFLICT DO NOTHING`,
      [scenario],
    );
  }

  async hasSignal(scenario: string) {
    const result = await this.pool.query(
      `SELECT 1 FROM "${this.schema}".signals WHERE scenario=$1`,
      [scenario],
    );
    return result.rowCount === 1;
  }

  async records(scenario?: string): Promise<ProbeRecord[]> {
    const result = await this.pool.query<ProbeRecord>(
      `SELECT sequence,scenario,kind,value FROM "${this.schema}".ledger
      WHERE ($1::text IS NULL OR scenario=$1) ORDER BY sequence`,
      [scenario ?? null],
    );
    return result.rows;
  }

  async drop() {
    await this.pool.query(`DROP SCHEMA IF EXISTS "${this.schema}" CASCADE`);
  }

  async close() {
    await this.pool.end();
  }
}
