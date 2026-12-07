/**
 * Player-Karte des Web-Kiosks (EPIC-P17 T17.2): reine Sicht auf einen Player-
 * Snapshot — Titel, Zeile 2, Fortschritt, Zeiten, Play/Pause, Lautstärke. Kein
 * DOM, keine Uhr außer übergebenen Millisekunden. Der Kiosk ist Fernbedienung
 * und startet nie Wiedergabe von selbst (W13): hier entsteht kein Auftrag.
 *
 * PlayerSnapshot ist das Ansichtsmodell des Kiosks, nicht der Hub-Contract —
 * die Abbildung aus `GET /api/player` legt T17.1 fest (AV-D5).
 */

export interface PlayerSnapshot {
  playing: boolean;
  title: string | null;
  artist: string | null;
  source: string | null;
  /** Position in Sekunden. */
  positionS: number;
  /** Länge in Sekunden; null = unbekannt (Stream). */
  lengthS: number | null;
  /** Lautstärke 0–100; null = unbekannt. */
  volume: number | null;
  /** ISO-8601 UTC des Snapshots — sein Alter entscheidet „veraltet“. */
  updatedAt: string;
}

/** Ab diesem Alter zeigt die Karte „veraltet“ statt einer laufenden Position (AC-P17-3). */
export const PLAYER_STALE_MS = 10_000;

/** Die fünf Handgriffe in fester Reihenfolge; Play/Pause ist eine Taste. */
export const PLAYER_CONTROLS = ["previous", "toggle", "next", "volumeDown", "volumeUp"] as const;
export type PlayerControl = (typeof PLAYER_CONTROLS)[number];

/** DOM-id der Taste je Handgriff (web/index.html). */
export const PLAYER_CONTROL_IDS: Readonly<Record<PlayerControl, string>> = {
  previous: "player-prev",
  toggle: "player-toggle",
  next: "player-next",
  volumeDown: "player-vol-down",
  volumeUp: "player-vol-up",
};

export type PlayPause = "play" | "pause";

export interface PlayerView {
  /** true = nichts aktiv (kein Titel, es spielt nichts) — die Karte sagt „nichts aktiv“ (AC-P17-8). */
  empty: boolean;
  title: string;
  /** „Interpret · Quelle“, leer wenn beides fehlt. */
  line2: string;
  /** Was die eine Taste auslöst: pause während der Wiedergabe, play sonst. */
  playPause: PlayPause;
  /** 0–100 oder null, wenn es nichts Belegtes gibt (veraltet, unbekannte Länge, nichts aktiv). */
  progressPct: number | null;
  positionText: string | null;
  lengthText: string | null;
  volumeText: string | null;
  stale: boolean;
  /** Hinweis in der Kartenzeile („veraltet“) oder null. */
  note: string | null;
}

export const PLAYER_EMPTY_TITLE = "nichts aktiv";
export const PLAYER_UNTITLED = "Titel unbekannt";
export const PLAYER_STALE_NOTE = "veraltet";

/** m:ss, ab einer Stunde h:mm:ss; Negatives und Unlesbares fallen auf 0:00. */
export function fmtPlayerClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

const text = (v: string | null): string => (v === null ? "" : v.trim());

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

const clockOf = (seconds: number | null): string | null => (seconds === null || !Number.isFinite(seconds) ? null : fmtPlayerClock(seconds));

export function playerView(snap: PlayerSnapshot, nowMs: number): PlayerView {
  const age = nowMs - Date.parse(snap.updatedAt);
  const stale = !Number.isFinite(age) || age > PLAYER_STALE_MS;
  const title = text(snap.title);
  const empty = !snap.playing && title === "";
  const artist = text(snap.artist);
  const source = text(snap.source);
  const length = snap.lengthS;
  const hasLength = length !== null && Number.isFinite(length) && length > 0;
  const hasProgress = !stale && !empty && hasLength && Number.isFinite(snap.positionS);
  const progressPct = hasProgress && length !== null ? Math.round(clamp(snap.positionS / length, 0, 1) * 1000) / 10 : null;
  return {
    empty,
    title: empty ? PLAYER_EMPTY_TITLE : title === "" ? PLAYER_UNTITLED : title,
    line2: [artist, source].filter((t) => t !== "").join(" · "),
    playPause: snap.playing ? "pause" : "play",
    progressPct,
    positionText: stale || empty ? null : fmtPlayerClock(snap.positionS),
    lengthText: empty ? null : hasLength ? clockOf(length) : null,
    volumeText: snap.volume === null || !Number.isFinite(snap.volume) ? null : `${Math.round(clamp(snap.volume, 0, 100))} %`,
    stale,
    note: stale && !empty ? PLAYER_STALE_NOTE : null,
  };
}

export type DemoPlayerState = "playing" | "stale" | "empty";

/**
 * Feste Demo-Snapshots für Golden-Bilder und Geräteabnahme (`overlay=player…`).
 * „stale“ trägt einen festen alten Zeitstempel und ist damit zu jeder Uhr nach
 * 2026 veraltet; „playing“ und „empty“ sind zum übergebenen Jetzt frisch.
 */
export function demoPlayerSnapshot(state: DemoPlayerState, nowMs: number = Date.now()): PlayerSnapshot {
  const fresh = new Date(nowMs).toISOString();
  switch (state) {
    case "playing":
      return { playing: true, title: "Neon Drift", artist: "Kiosk Demo", source: "cliamp", positionS: 83, lengthS: 225, volume: 40, updatedAt: fresh };
    case "stale":
      return { playing: true, title: "Neon Drift", artist: "Kiosk Demo", source: "cliamp", positionS: 83, lengthS: 225, volume: 40, updatedAt: "2026-01-01T00:00:00.000Z" };
    case "empty":
      return { playing: false, title: null, artist: null, source: null, positionS: 0, lengthS: null, volume: null, updatedAt: fresh };
    default:
      throw new Error(`player: unbekannter Demo-Stand "${String(state)}"`);
  }
}
