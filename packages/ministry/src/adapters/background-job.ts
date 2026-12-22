export class BackgroundJob {
  healthy = false;
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;
  constructor(
    private readonly name: string,
    private readonly run: () => Promise<void>,
    private readonly intervalMs: number,
  ) {}
  start() {
    const tick = () => {
      if (this.pending) return;
      this.pending = this.run()
        .then(() => {
          this.healthy = true;
        })
        .catch(() => {
          this.healthy = false;
          console.error(JSON.stringify({ component: this.name, status: "unavailable" }));
        })
        .finally(() => {
          this.pending = undefined;
        });
    };
    tick();
    this.timer = setInterval(tick, this.intervalMs);
  }
  async stop() {
    clearInterval(this.timer);
    await this.pending;
  }
}
