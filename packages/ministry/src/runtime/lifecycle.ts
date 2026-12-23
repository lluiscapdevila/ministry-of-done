import type { Server } from "node:http";
import type { Express } from "express";
import type { Pool } from "pg";
import type { BackgroundJob } from "../adapters/background-job.js";
export interface DrainingWorker {
  close(): Promise<void>;
}
export function listen(app: Express, port: number, host: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => resolve(server));
    server.once("error", reject);
    server.requestTimeout = 10000;
    server.headersTimeout = 10000;
    server.keepAliveTimeout = 5000;
  });
}
export async function bounded<T>(work: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("runtime_deadline")), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export class Lifecycle {
  draining = false;
  server?: Server;
  worker?: DrainingWorker;
  private stopping?: Promise<void>;
  constructor(
    private readonly pool: Pick<Pool, "end">,
    private readonly jobs: Pick<BackgroundJob, "stop">[],
  ) {}
  stop(): Promise<void> {
    this.draining = true;
    this.stopping ??= this.close();
    return this.stopping;
  }
  private async close() {
    const results = await Promise.allSettled([
      this.worker?.close(),
      ...this.jobs.map((job) => job.stop()),
      new Promise<void>((resolve, reject) => {
        if (!this.server) {
          resolve();
          return;
        }
        this.server.close((error) => (error ? reject(error) : resolve()));
      }),
    ]);
    await this.pool.end();
    if (results.some((result) => result.status === "rejected"))
      throw new Error("runtime_shutdown_failed");
  }
}
export async function drain(lifecycle: Lifecycle): Promise<boolean> {
  try {
    await bounded(lifecycle.stop(), 25000);
    return true;
  } catch {
    console.error(JSON.stringify({ component: "runtime", status: "shutdown_incomplete" }));
    return false;
  }
}

export function onSignals(lifecycle: Lifecycle) {
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, async () => {
      if (!lifecycle.draining && !(await drain(lifecycle))) process.exit(1);
    });
}

export async function watchWorker(
  lifecycle: Lifecycle,
  closed: Promise<void>,
  exit: (code: number) => void = process.exit,
) {
  // A terminal closure is different from a transient SDK reconnect.
  await closed.catch(() => undefined);
  if (lifecycle.draining) return;
  console.error(JSON.stringify({ component: "runtime", status: "worker_closed" }));
  await drain(lifecycle);
  exit(1);
}
