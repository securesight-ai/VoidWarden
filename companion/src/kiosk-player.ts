import { PlayerStateResponseSchema } from "@ancientvoid/contracts";
import {
  isKioskPlayerCommand,
  KIOSK_PLAYER_COMMANDS,
  type KioskPlayerCommand,
  type KioskPlayerState,
  type PlayerSnapshot,
} from "../../protocol/src/kiosk-player.ts";

const MIN_POLL_MS = 1500;
const TIMEOUT_MS = 3500;

function failed(issue: KioskPlayerState["issue"]): KioskPlayerState {
  return { snapshot: null, controls: [], issue };
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function caption(value: unknown): string | null {
  return typeof value === "string" ? value.trim().slice(0, 100) : null;
}

function project(snapshot: Record<string, unknown>, now: number): PlayerSnapshot {
  const track = record(snapshot.track);
  const db = number(snapshot.volume);
  return {
    playing: snapshot.state === "playing",
    title: caption(track?.title),
    artist: caption(track?.artist),
    source: track === null ? null : track.stream === true ? "Stream" : "cliamp",
    positionS: number(snapshot.position),
    lengthS: number(snapshot.duration) ?? number(track?.duration_secs),
    volume: db === null ? null : Math.round(Math.min(1, 10 ** (db / 20)) * 100),
    updatedAt: new Date(now).toISOString(),
  };
}

export class KioskPlayer {
  private cached: { state: KioskPlayerState; at: number } | null = null;
  private pending: Promise<KioskPlayerState> | null = null;
  private writing = false;
  private readonly base: string;
  private readonly request: typeof fetch;
  private readonly now: () => number;

  constructor(base: string, request: typeof fetch = fetch, now: () => number = Date.now) {
    this.base = base.replace(/\/$/u, "");
    this.request = request;
    this.now = now;
  }

  read(force = false): Promise<KioskPlayerState> {
    if (this.pending !== null) return this.pending;
    if (!force && this.cached !== null && this.now() - this.cached.at < MIN_POLL_MS) {
      return Promise.resolve(this.cached.state);
    }
    const job = this.load().then((state) => {
      this.cached = { state, at: this.now() };
      return state;
    }).finally(() => { this.pending = null; });
    this.pending = job;
    return job;
  }

  async call(command: KioskPlayerCommand): Promise<KioskPlayerState> {
    if (this.writing) return { ...(this.cached?.state ?? failed(null)), issue: "busy" };
    this.writing = true;
    try {
      await this.pending;
      const response = await this.request(this.base + "/api/player/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(KIOSK_PLAYER_COMMANDS[command]),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok || record(await response.json())?.ok !== true) {
        return { ...(this.cached?.state ?? failed(null)), issue: "command_failed" };
      }
      // A read already in flight may have observed the pre-command state.
      await this.pending;
      return await this.read(true);
    } catch {
      return { ...(this.cached?.state ?? failed(null)), issue: "command_failed" };
    } finally {
      this.writing = false;
    }
  }

  private async load(): Promise<KioskPlayerState> {
    try {
      const response = await this.request(this.base + "/api/player", { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) return failed("unreachable");
      const parsed = PlayerStateResponseSchema.safeParse(await response.json());
      if (!parsed.success) return failed("invalid");
      const { status, snapshot } = parsed.data;
      if (status.status !== "running" || snapshot === null) return failed("unavailable");
      if (status.device === "none") return failed("no_device");
      if (typeof snapshot.state !== "string") return failed("invalid");
      const controls = Object.entries(KIOSK_PLAYER_COMMANDS)
        .filter(([, call]) => status.capabilities.includes(call.op))
        .map(([command]) => command)
        .filter(isKioskPlayerCommand);
      return { snapshot: project(snapshot, this.now()), controls, issue: null };
    } catch {
      return failed("unreachable");
    }
  }
}
