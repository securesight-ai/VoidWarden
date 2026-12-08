export const KIOSK_PLAYER_COMMANDS = {
  play: { op: "play" },
  pause: { op: "pause" },
  toggle: { op: "toggle" },
  next: { op: "next" },
  previous: { op: "prev" },
  volumeUp: { op: "volume.adjust", params: { value: 5 } },
  volumeDown: { op: "volume.adjust", params: { value: -5 } },
} as const;

export type KioskPlayerCommand = keyof typeof KIOSK_PLAYER_COMMANDS;

export function isKioskPlayerCommand(value: unknown): value is KioskPlayerCommand {
  return typeof value === "string" && Object.hasOwn(KIOSK_PLAYER_COMMANDS, value);
}

export interface PlayerSnapshot {
  playing: boolean;
  title: string | null;
  artist: string | null;
  source: string | null;
  positionS: number | null;
  lengthS: number | null;
  volume: number | null;
  updatedAt: string;
}

export interface KioskPlayerState {
  snapshot: PlayerSnapshot | null;
  controls: KioskPlayerCommand[];
  issue: "unreachable" | "unavailable" | "no_device" | "invalid" | "command_failed" | "busy" | null;
}
