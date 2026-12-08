import type { KioskPlayerCommand, KioskPlayerState } from "../../protocol/src/kiosk-player.ts";

const FAST_MS = 2000;
const IDLE_MS = 15_000;
const OFFLINE: KioskPlayerState = { snapshot: null, controls: [], issue: "unreachable" };

export class LivePlayer {
  private timer: number | null = null;
  private active = false;
  private open = false;
  private polling = false;
  private writing = false;
  private generation = 0;
  private readonly publish: (state: KioskPlayerState) => void;

  constructor(publish: (state: KioskPlayerState) => void) {
    this.publish = publish;
  }

  update(active: boolean, open: boolean): void {
    if (this.active === active && this.open === open) return;
    this.active = active;
    this.open = open;
    this.generation += 1;
    this.clearTimer();
    if (active) void this.poll();
  }

  async control(command: KioskPlayerCommand): Promise<void> {
    if (!this.active || !this.open || this.writing) return;
    this.writing = true;
    const generation = ++this.generation;
    this.clearTimer();
    try {
      const result = await this.request(command);
      if (this.active && this.generation === generation) this.publish(result);
    } finally {
      this.writing = false;
      this.schedule();
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.clearTimer();
    if (!this.active || this.writing || this.polling) return;
    this.timer = window.setTimeout(() => { void this.poll(); }, this.open ? FAST_MS : IDLE_MS);
  }

  private async poll(): Promise<void> {
    if (!this.active || this.polling || this.writing) return;
    this.polling = true;
    const generation = this.generation;
    try {
      const result = await this.request();
      if (this.active && this.generation === generation) this.publish(result);
    } finally {
      this.polling = false;
      if (this.active && !this.writing && this.generation !== generation) void this.poll();
      else this.schedule();
    }
  }

  private async request(command?: KioskPlayerCommand): Promise<KioskPlayerState> {
    try {
      const init: RequestInit = { cache: "no-store", signal: AbortSignal.timeout(6000) };
      if (command !== undefined) {
        init.method = "POST";
        init.headers = { "content-type": "application/json" };
        init.body = JSON.stringify(command);
      }
      const response = await fetch("/player", init);
      return response.ok ? await response.json() as KioskPlayerState : OFFLINE;
    } catch {
      return OFFLINE;
    }
  }
}
