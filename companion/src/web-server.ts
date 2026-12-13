import { isKioskPlayerCommand } from "../../protocol/src/kiosk-player.ts";
import type { KioskPlayer } from "./kiosk-player.ts";
/**
 * Web-Server-Modul (EPIC-P10 T10.3, ADR-0011): opt-in WebSocket-Export des
 * Companion-Zustands für die PWA plus statische Auslieferung von web/dist.
 * Der Browser bekommt nie ein Hub-Token: Der Datenstrom liest vom Companion
 * mit dem read-only Agent-Token (P1-Muster), Decide-Aufrufe proxied der Server
 * mit dem display:web-1-Token (P3-Muster, Ergebnis T10.1).
 *
 * Frames (JSON, ein Objekt pro WS-Text-Message): hello-frei — nach dem
 * Upgrade sofort snapshot, danach state_change bei jedem neuen Poll-Seq,
 * heartbeat analog P1. Kein Link-Protokoll: kein v-Feld, K5 gilt nicht
 * (ADR-0011 §2). Fixtures: protocol/fixtures/ws/ (check:protocol).
 */
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { readFileSync } from "node:fs";
import type { AggregateResult, PendingApproval, SessionSummary } from "./aggregate.ts";
import type { DecideOutcome } from "./decide.ts";
import type { DraftOutcome } from "./draft.ts";
import type { Logger } from "./log.ts";
import { kioskVoiceControl, MAX_KIOSK_AUDIO_CHUNK, MAX_KIOSK_RECORDING_MS, type KioskVoiceStatus } from "../../protocol/src/kiosk-recording.ts";
import { KioskRecording, type CompletedKioskRecording } from "./kiosk-recording.ts";
import { kioskVoiceConfirmation, type KioskVoicePreview } from "../../protocol/src/kiosk-confirmation.ts";
import { KioskConfirmation, type KioskPlanOffer } from "./kiosk-confirmation.ts";

export interface WebSessionItem {
  id: string;
  name: string;
  status: string;
  /** ISO-8601 UTC des letzten Events (SessionRecord.updatedAt). */
  updatedAt: string;
  /** ISO-8601 UTC aus lastActivity.at, wenn vorhanden. */
  lastActivityAt: string | null;
  /** Letzte Assistant-Nachricht (Companion-Aggregation, T10.1); null = noch keine geholt. */
  lastAssistantMessage: string | null;
  /** true, wenn eine wartende Freigabe diese Session betrifft. */
  attention: boolean;
  /** EPIC-P13 T13.3 (ADR-0012 Punkt 9): Session-Titel jeder titleSource,
   * bereinigt ≤ 40; weggelassen wenn leer/fehlend (Client zeigt `name`). */
  title?: string;
  /** EPIC-P13 T13.3: Aktivitätszeile aus lastActivity (Vorlage, ≤ 40, nur Anzeige). */
  activity?: string;
  /** EPIC-P13 T13.3: "approval" | "question", wenn eine wartende Freigabe diese
   * Session betrifft; bei mehreren gewinnt "approval". */
  needs?: "approval" | "question";
}

export interface WebSnapshotFrame {
  type: "snapshot";
  seq: number;
  ts: string;
  state: AggregateResult["state"];
  sessions: SessionSummary;
  sessionList: WebSessionItem[];
  approval: PendingApproval | null;
  hub: "up" | "down";
  /** T13.5/P10-Retro: UI-Vorgaben aus der Config — additiv, nur gesetzt, wenn die Schlüssel stehen. */
  ui?: { approveGesture?: "tap" | "hold"; idleTicker?: boolean; kioskVoice?: boolean; kioskPlayer?: boolean };
}

export interface WebStateChangeFrame {
  type: "state_change";
  seq: number;
  ts: string;
  state: AggregateResult["state"];
  sessions?: SessionSummary;
  approval?: PendingApproval | null;
  hub?: "up" | "down";
  /** Vollständige Session-Liste, wenn sie sich geändert hat. */
  sessionList?: WebSessionItem[];
}

export interface WebHeartbeatFrame {
  type: "heartbeat";
  ts: string;
}

/** Antwort des Decide-Proxys an den sendenden Client (nur dieser, kein Broadcast). */
export interface WebDecideResultFrame {
  type: "decide_result";
  ts: string;
  action_id: string;
  outcome: "decided" | "conflict" | "rejected_by_policy" | "not_decidable" | "already_decided" | "error";
  hub_status: string | null;
}

/**
 * Nyx-Stimme (EPIC-P11 T11.5): Audio-Cue-Ankündigung. Die PWA lädt das WAV
 * danach vom HTTP-Endpoint /voice/<id> (gleicher Origin wie die PWA — kein
 * Token, kein Cloud-Dienst, W9). error=true = Synthese fehlgeschlagen →
 * sichtbarer Fehler statt stillem Ausfall (fail loud).
 */
export interface WebVoiceFrame {
  type: "voice";
  ts: string;
  id: string;
  state: string;
  phrase: string;
  error: boolean;
}

/** Voice → Session-Entwurf (AncientVoid ADR-0069); nie ein Steer. */
export interface WebDraftResultFrame {
  type: "draft_result";
  ts: string;
  session_id: string;
  outcome: "saved" | "conflict" | "not_available" | "error";
  revision: number | null;
}

export type WebServerFrame =
  | WebSnapshotFrame
  | WebStateChangeFrame
  | WebHeartbeatFrame
  | WebDecideResultFrame
  | WebVoiceFrame
  | WebDraftResultFrame
  | KioskVoiceStatus
  | KioskVoicePreview;

/**
 * W9 (T10.6): Der Web-Decide-Proxy entscheidet nur, wenn die action_id der
 * zuletzt projizierten Approval entspricht UND diese decidable ist
 * (destructive/reasonRequired/question → false, ADR-0001/ADR-0048).
 * Unbekannte IDs werden konservativ abgelehnt — nie raten.
 */
export function webDecidable(current: PendingApproval | null | undefined, actionId: string): boolean {
  return current?.action_id === actionId ? current.decidable : false;
}

export interface WebServerOptions {
  host: string;
  port: number;
  optInAllInterfaces: boolean;
  heartbeatMs: number;
  /** Liefert den aktuellen Zustand (seq = Zähler des Companion-Polls). */
  getWebState: () => { seq: number; frame: Omit<WebSnapshotFrame, "type" | "seq"> } | null;
  /** Decide-Proxy (EPIC-P10 T10.6); null = Web-Client read-only. */
  decide: ((actionId: string, decision: "approve" | "decline") => Promise<DecideOutcome>) | null;
  /** Voice → Hub-Composer (ADR-0069); null = kein Entwurf vom Kiosk. */
  putDraft?: ((sessionId: string, text: string) => Promise<DraftOutcome>) | null;
  staticDir?: string;
  player?: Pick<KioskPlayer, "read" | "call">;
  onPlayerCommandFailed?: () => void;
  onKioskRecording?: (
    recording: CompletedKioskRecording,
    confirmationId: string | null,
  ) => Promise<void | { kind: "plan"; plan: KioskPlanOffer } | { kind: "confirmation"; text: string } | { kind: "read"; summary: string }>;
  /** EPIC-P11 T11.5: WAV-Cue-Auslieferung für /voice/:id; undefined/null = Endpoint 404. */
  /** T11.12: /say — beliebigen Text via TTS-Kette sprechen; undefined = Endpoint deaktiviert. */
  sayText?: ((text: string, lang?: "de" | "en") => Promise<Uint8Array>) | undefined;
  /** EPIC-P19: /summary — Kurzfassung der letzten Agent-Nachricht einer Session; null = Endpoint 501. */
  summary?: ((sessionId: string) => Promise<{ text: string; lang: "de" | "en" } | null>) | null;
  /** T11.14: Sprache global umschalten (DE/EN). */
  setLang?: (lang: "de" | "en") => void;
  getVoiceCue?: ((id: string) => { wav: Uint8Array; state: string } | null) | null;
  log: Logger;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".ico": "image/x-icon",
};

interface ClientEntry {
  socket: Socket;
  recording: KioskRecording | null;
  recordingTimer: ReturnType<typeof setTimeout> | null;
  confirmation: KioskConfirmation;
  recordingPlanId: string | null;
  voiceBusy: boolean;
  voiceEpoch: number;
  send: (frame: WebServerFrame) => void;
}

/** Sec-WebSocket-Accept (RFC 6455 §4.2.2) — nur Handshake, kein Sicherheitszweck. */
export function wsAccept(key: string): string {
  return createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
}

/** Server→Client-Text-Frame (unmasked, RFC 6455 §5.2). */
export function encodeWsText(payload: string): Buffer {
  const len = Buffer.byteLength(payload);
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header.writeUInt8(0x81, 0);
    header.writeUInt8(len, 1);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header.writeUInt8(0x81, 0);
    header.writeUInt8(126, 1);
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header.writeUInt8(0x81, 0);
    header.writeUInt8(127, 1);
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, Buffer.from(payload, "utf8")]);
}

export class WebServer {
  private httpServer: Server | null = null;
  private sockets = new Set<ClientEntry>();
  private heartbeatHandle: ReturnType<typeof setInterval> | null = null;
  private readonly opts: WebServerOptions;
  private lastSentSeq = -1;

  constructor(opts: WebServerOptions) {
    this.opts = opts;
    if (opts.host === "0.0.0.0" && !opts.optInAllInterfaces) {
      throw new Error("web: host 0.0.0.0 erfordert optInAllInterfaces=true (ADR-0011 §4)");
    }
  }

  async start(): Promise<void> {
    const server = createServer((req, res) => this.handleHttp(req, res));
    server.on("upgrade", (req, socket) => this.handleUpgrade(req, socket as Socket));
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.opts.port, this.opts.host, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    this.httpServer = server;
    this.heartbeatHandle = setInterval(() => {
      const frame: WebHeartbeatFrame = { type: "heartbeat", ts: new Date().toISOString() };
      for (const s of this.sockets) s.send(frame);
    }, this.opts.heartbeatMs);
    // Alleiniger Heartbeat-Timer darf den Prozess nicht am Leben halten (Tests, CLI).
    this.heartbeatHandle.unref?.();
    this.opts.log.info("web:listening", { host: this.opts.host, port: this.opts.port });
  }

  async stop(): Promise<void> {
    if (this.heartbeatHandle !== null) clearInterval(this.heartbeatHandle);
    this.heartbeatHandle = null;
    for (const s of this.sockets) s.socket.destroy();
    this.sockets.clear();
    const server = this.httpServer;
    if (server === null) return;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    this.httpServer = null;
  }

  get clientCount(): number {
    return this.sockets.size;
  }

  /** Vom Companion nach jedem Hub-Poll aufgerufen: neuer seq → Broadcast. */
  onState(): void {
    const current = this.opts.getWebState();
    if (current === null) return;
    if (current.seq === this.lastSentSeq) return;
    const first = this.lastSentSeq < 0;
    this.lastSentSeq = current.seq;
    const frame: WebServerFrame = first
      ? { type: "snapshot", seq: current.seq, ...current.frame }
      : { type: "state_change", seq: current.seq, ...current.frame };
    for (const s of this.sockets) {
      if (current.frame.approval !== null) {
        s.voiceEpoch += 1;
        this.clearRecording(s);
        s.confirmation.cancel();
      }
      // A connection opened before the first Hub poll also needs capabilities.
      s.send(frame.type === "snapshot" && s.recording !== null
        ? { ...frame, ui: { ...frame.ui, kioskVoice: true } }
        : frame);
    }
  }

  /** EPIC-P11 T11.5: Voice-Cue an alle Clients broadcasten (nach Synthese). */
  broadcastVoice(frame: Omit<WebVoiceFrame, "type" | "ts">): void {
    const full: WebVoiceFrame = { type: "voice", ts: new Date().toISOString(), ...frame };
    for (const s of this.sockets) s.send(full);
  }

  private sendFrame(socket: Socket, frame: WebServerFrame): void {
    socket.write(encodeWsText(JSON.stringify(frame)));
  }

  private handleUpgrade(req: IncomingMessage, socket: Socket): void {
    const key = req.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${wsAccept(key)}\r\n\r\n`,
    );
    socket.setTimeout(this.opts.heartbeatMs * 3);
    const origin = req.headers.origin;
    const host = req.headers.host;
    const voiceAvailable = this.opts.onKioskRecording !== undefined && host !== undefined &&
      (origin === `http://${host}` || origin === `https://${host}`);
    const entry: ClientEntry = {
      socket,
      recording: voiceAvailable ? new KioskRecording() : null,
      recordingTimer: null,
      confirmation: new KioskConfirmation(),
      recordingPlanId: null,
      voiceBusy: false,
      voiceEpoch: 0,
      send: (frame) => {
        if (!socket.destroyed && socket.writable) this.sendFrame(socket, frame);
      },
    };
    this.sockets.add(entry);
    const current = this.opts.getWebState();
    if (current !== null) {
      this.lastSentSeq = Math.max(this.lastSentSeq, current.seq);
      const frame = current.frame;
      entry.send({ type: "snapshot", seq: current.seq, ...frame,
        ...(voiceAvailable ? { ui: { ...frame.ui, kioskVoice: true } } : {}),
      });
    }
    let buffer: Uint8Array = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buffer = this.handleClientData(entry, Buffer.concat([buffer as Buffer, chunk]));
    });
    const remove = () => {
      this.clearRecording(entry);
      entry.confirmation.cancel();
      this.sockets.delete(entry);
      this.opts.log.info("web:ws_closed", { clients: this.sockets.size });
    };
    socket.on("close", remove);
    socket.on("error", remove);
    this.opts.log.info("web:ws_open", { clients: this.sockets.size });
  }

  /** Minimaler WS-Client-Frame-Reader: Text (Decide), close (0x8), ping (0x9 → pong).
   * Verarbeitet so viele komplette Frames wie im Buffer sind, Rest bleibt zurück. */
  private handleClientData(entry: ClientEntry, chunk: Buffer): Buffer {
    let offset = 0;
    while (offset + 2 <= chunk.length) {
      const b0 = chunk[offset] ?? 0;
      const b1 = chunk[offset + 1] ?? 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let headerLen = 2;
      if (len === 126) {
        if (offset + 4 > chunk.length) return chunk.subarray(offset);
        len = chunk.readUInt16BE(offset + 2);
        headerLen = 4;
      } else if (len === 127) {
        if (offset + 10 > chunk.length) return chunk.subarray(offset);
        len = Number(chunk.readBigUInt64BE(offset + 2));
        headerLen = 10;
      }
      const lengthLimit = opcode === 0x2 ? MAX_KIOSK_AUDIO_CHUNK : 65_536;
      if (!Number.isSafeInteger(len) || len > lengthLimit || (opcode === 0x2 && (!masked || (b0 & 0x80) === 0))) {
        this.opts.log.warn("web:ws_invalid_frame", { opcode });
        entry.socket.destroy();
        return Buffer.alloc(0);
      }
      const maskLen = masked ? 4 : 0;
      if (offset + headerLen + maskLen + len > chunk.length) return chunk.subarray(offset);
      const maskKey = chunk.subarray(offset + headerLen, offset + headerLen + maskLen);
      const payload = chunk.subarray(offset + headerLen + maskLen, offset + headerLen + maskLen + len);
      if (masked) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] = payload[i]! ^ (maskKey[i % 4] ?? 0);
        }
      }
      if (opcode === 0x8) {
        // close: Opcode-Antwort senden und Verbindung beenden (RFC 6455 §5.5.1)
        entry.socket.end(Buffer.from([0x88, 0x00]));
        return Buffer.alloc(0);
      }
      if (opcode === 0x9) {
        // ping → pong mit gleichem Payload
        const pong = Buffer.alloc(2 + payload.length);
        pong.writeUInt8(0x8a, 0);
        pong.writeUInt8(payload.length, 1);
        payload.copy(pong, 2);
        entry.socket.write(pong);
      } else if (opcode === 0x1) {
        this.handleClientMessage(entry, payload.toString("utf8"));
      } else if (opcode === 0x2) {
        if (entry.recording?.append(payload, Date.now()) !== true) {
          this.clearRecording(entry);
          entry.send({ type: "voice_recording_status", state: "invalid" });
        }
      }
      offset += headerLen + maskLen + len;
    }
    return chunk.subarray(offset);
  }

  private handleClientMessage(entry: ClientEntry, text: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      this.opts.log.warn("web:ws_bad_message", {});
      return;
    }
    if (msg === null || typeof msg !== "object") {
      this.opts.log.warn("web:ws_bad_message", {});
      return;
    }
    const m = msg as { type?: string; action_id?: unknown; decision?: unknown; session_id?: unknown; text?: unknown };
    if (m.type === "voice_start" || m.type === "voice_end") {
      this.handleRecordingControl(entry, msg);
      return;
    }
    if (m.type === "voice_confirmation") {
      const confirmation = kioskVoiceConfirmation(msg);
      if (confirmation === null || !this.canAcceptVoice(entry)) return;
      const run = entry.confirmation.accept(confirmation, Date.now());
      if (run !== null) this.runConfirmedPlan(entry, run);
      else entry.send({ type: "voice_recording_status", state: "cancelled" });
      return;
    }
    if (m.type === "draft") {
      this.handleDraftMessage(entry, m);
      return;
    }
    if (m.type !== "decide") {
      this.opts.log.warn("web:ws_unknown_type", { type: typeof m.type === "string" ? m.type : "?" });
      return;
    }
    if (typeof m.action_id !== "string" || (m.decision !== "approve" && m.decision !== "decline")) {
      this.opts.log.warn("web:decide_invalid", {});
      return;
    }
    const actionId = m.action_id;
    const decision = m.decision;
    if (this.opts.decide === null) {
      entry.send({ type: "decide_result", ts: new Date().toISOString(), action_id: actionId, outcome: "not_decidable", hub_status: null });
      return;
    }
    void this.opts
      .decide(actionId, decision)
      .then((out: DecideOutcome) => {
        const hubStatus = out.kind === "error" ? null : out.kind === "decided" || out.kind === "conflict" ? out.hub_status : null;
        entry.send({
          type: "decide_result",
          ts: new Date().toISOString(),
          action_id: actionId,
          outcome: out.kind,
          hub_status: hubStatus,
        });
      })
      .catch((err: unknown) => {
        entry.send({
          type: "decide_result",
          ts: new Date().toISOString(),
          action_id: actionId,
          outcome: "error",
          hub_status: null,
        });
        this.opts.log.warn("web:decide_error", { error: String(err).slice(0, 120) });
      });
  }

  private clearRecording(entry: ClientEntry): void {
    entry.recording?.cancel();
    if (entry.recordingTimer !== null) clearTimeout(entry.recordingTimer);
    entry.recordingTimer = null;
    entry.recordingPlanId = null;
  }

  private canAcceptVoice(entry: ClientEntry): boolean {
    return !entry.socket.destroyed && entry.recording !== null &&
      this.opts.getWebState()?.frame.approval === null;
  }

  private runConfirmedPlan(entry: ClientEntry, run: () => Promise<void>): void {
    entry.voiceBusy = true;
    void Promise.resolve().then(run).then(
      () => entry.send({ type: "voice_recording_status", state: "confirmed" }),
      () => this.failVoice(entry),
    ).finally(() => { entry.voiceBusy = false; });
  }

  private failVoice(entry: ClientEntry): void {
    this.opts.log.warn("web:kiosk_recording_failed", {});
    entry.send({ type: "voice_recording_status", state: "failed" });
  }

  private handleRecordingControl(entry: ClientEntry, input: unknown): void {
    const recording = entry.recording;
    const onRecording = this.opts.onKioskRecording;
    if (recording === null || onRecording === undefined || !this.canAcceptVoice(entry) || entry.voiceBusy) {
      this.clearRecording(entry);
      entry.send({ type: "voice_recording_status", state: "unavailable" });
      return;
    }
    const frame = kioskVoiceControl(input);
    if (frame === null) {
      this.clearRecording(entry);
      entry.send({ type: "voice_recording_status", state: "invalid" });
      return;
    }
    const now = Date.now();
    if (frame.type === "voice_start") {
      if (!recording.start(frame, now)) {
        this.clearRecording(entry);
        entry.send({ type: "voice_recording_status", state: "invalid" });
        return;
      }
      entry.recordingPlanId = entry.confirmation.currentId(now);
      entry.recordingTimer = setTimeout(() => this.clearRecording(entry), MAX_KIOSK_RECORDING_MS + 1000);
      entry.recordingTimer.unref();
      return;
    }
    const audio = recording.finish(frame.submit, now);
    const confirmationId = entry.recordingPlanId;
    this.clearRecording(entry);
    if (!frame.submit) return;
    if (audio === null) {
      entry.send({ type: "voice_recording_status", state: "invalid" });
      return;
    }
    entry.voiceBusy = true;
    const epoch = entry.voiceEpoch;
    void Promise.resolve().then(() => onRecording(audio, confirmationId)).then((result) => {
      entry.voiceBusy = false;
      if (epoch !== entry.voiceEpoch || !this.canAcceptVoice(entry)) return;
      if (confirmationId !== null) {
        const word = result?.kind === "confirmation" ? result.text : "";
        const run = entry.confirmation.acceptWord(confirmationId, word, Date.now());
        if (run !== null) this.runConfirmedPlan(entry, run);
        else entry.send({ type: "voice_recording_status", state: "cancelled" });
      } else if (result?.kind === "plan") {
        const { id, summary } = result.plan;
        if (id.length < 1 || id.length > 64 || summary.length < 1 || summary.length > 240) {
          this.failVoice(entry);
          return;
        }
        entry.confirmation.offer(result.plan, audio.lang, Date.now());
        entry.send({ type: "voice_preview", id, summary });
      } else if (result?.kind === "read") {
        entry.send({ type: "voice_recording_status", state: "accepted", summary: result.summary, lang: audio.lang });
      } else {
        entry.send({ type: "voice_recording_status", state: "accepted" });
      }
    }, () => {
      entry.voiceBusy = false;
      this.failVoice(entry);
    });
  }

  private handleDraftMessage(entry: ClientEntry, m: { session_id?: unknown; text?: unknown }): void {
    if (typeof m.session_id !== "string" || m.session_id.length < 1 || m.session_id.length > 64 || typeof m.text !== "string") {
      this.opts.log.warn("web:draft_invalid", {});
      return;
    }
    const sessionId = m.session_id;
    const put = this.opts.putDraft;
    if (put == null) {
      entry.send({ type: "draft_result", ts: new Date().toISOString(), session_id: sessionId, outcome: "not_available", revision: null });
      return;
    }
    void put(sessionId, m.text)
      .then((out: DraftOutcome) => {
        const revision = out.kind === "saved" || out.kind === "conflict" ? out.revision : null;
        entry.send({
          type: "draft_result",
          ts: new Date().toISOString(),
          session_id: sessionId,
          outcome: out.kind,
          revision,
        });
      })
      .catch((err: unknown) => {
        entry.send({
          type: "draft_result",
          ts: new Date().toISOString(),
          session_id: sessionId,
          outcome: "error",
          revision: null,
        });
        this.opts.log.warn("web:draft_error", { error: String(err).slice(0, 120) });
      });
  }

  private async servePlayer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const player = this.opts.player;
    const json = (status: number, body: unknown): void => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    if (player === undefined) { json(404, { error: "unavailable" }); return; }
    if (req.method === "GET") { json(200, await player.read()); return; }
    if (req.method !== "POST") { json(405, { error: "method" }); return; }
    const host = req.headers.host;
    if (host === undefined || (req.headers.origin !== `http://${host}` && req.headers.origin !== `https://${host}`) ||
        req.headers["sec-fetch-site"] === "cross-site") {
      json(403, { error: "origin" }); return;
    }
    const current = this.opts.getWebState();
    if (current?.frame.approval !== null || current.frame.hub !== "up") {
      json(409, { error: "unavailable" }); return;
    }
    let body = "";
    try {
      for await (const chunk of req as AsyncIterable<Buffer>) {
        body += chunk.toString("utf8");
        if (body.length > 128) { json(413, { error: "size" }); return; }
      }
      const command: unknown = JSON.parse(body);
      if (!isKioskPlayerCommand(command)) { json(400, { error: "command" }); return; }
      const state = this.opts.getWebState();
      if (state?.frame.approval !== null || state.frame.hub !== "up") {
        json(409, { error: "unavailable" }); return;
      }
      const result = await player.call(command);
      if (result.issue !== null && result.issue !== "busy") {
        this.opts.onPlayerCommandFailed?.();
        this.opts.log.warn("web:player_cmd_failed", { issue: result.issue });
      }
      json(200, result);
    } catch {
      json(400, { error: "invalid" });
    }
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    if ((req.url ?? "").split("?")[0] === "/player") {
      void this.servePlayer(req, res);
      return;
    }
    // EPIC-P11 T11.5: Audio-Cue-Auslieferung (vor dem Static-Block, kein staticDir nötig).
        // T11.14: /lang — DE/EN umschalten
    const langMatch = /^\/lang$/.exec((req.url ?? "").split("?")[0] ?? "");
    if (req.method === "POST" && langMatch !== null) {
      let lbody = "";
      req.on("data", (c: Buffer) => { lbody += c.toString("utf8"); });
      req.on("end", () => {
        try {
          const lp: { lang?: unknown } = JSON.parse(lbody) as { lang?: unknown };
          if (lp.lang !== "de" && lp.lang !== "en") { res.writeHead(400); res.end("lang must be de|en"); return; }
          const fn = this.opts.setLang;
          if (typeof fn === "function") fn(lp.lang);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, lang: lp.lang }));
        } catch { res.writeHead(400); res.end("bad json"); }
      });
      return;
    }
    // T11.12: /say — Text vorlesen (gleiche TTS-Kette wie Cues, kein Cache)
    const sayMatch = /^\/say$/.exec((req.url ?? "").split("?")[0] ?? "");
    if (req.method === "POST" && sayMatch !== null) {
      const sayFn = this.opts.sayText;
      if (typeof sayFn !== "function") { res.writeHead(501); res.end("say disabled"); return; }
      let body = "";
      req.on("data", (c: Buffer) => { body += c.toString("utf8"); });
      req.on("end", () => {
        try {
          const parsed: { text?: unknown; lang?: unknown } = JSON.parse(body) as { text?: unknown; lang?: unknown };
          const text = typeof parsed.text === "string" ? parsed.text.slice(0, 600) : "";
          const lang = parsed.lang === "en" || parsed.lang === "de" ? parsed.lang : undefined;
          if (text === "") { res.writeHead(400); res.end("text required"); return; }
          sayFn(text, lang)
            .then((wav) => {
              res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": String(wav.byteLength) });
              res.end(wav);
            })
            .catch((err: unknown) => {
              res.writeHead(502); res.end(`tts error: ${String(err).slice(0, 120)}`);
            });
        } catch { res.writeHead(400); res.end("bad json"); }
      });
      return;
    }
    // EPIC-P19: /summary — Kurzfassung der letzten Agent-Nachricht (lesen, gleiche TTS-Sprache)
    const summaryMatch = /^\/summary$/.exec((req.url ?? "").split("?")[0] ?? "");
    if (req.method === "POST" && summaryMatch !== null) {
      const summaryFn = this.opts.summary;
      if (typeof summaryFn !== "function") { res.writeHead(501); res.end("summary disabled"); return; }
      let sbody = "";
      req.on("data", (c: Buffer) => { sbody += c.toString("utf8"); });
      req.on("end", () => {
        let parsed: { session_id?: unknown } = {};
        try { parsed = JSON.parse(sbody) as { session_id?: unknown }; } catch { /* unten 400 */ }
        const sessionId = parsed.session_id;
        if (sbody.length > 256 || typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(sessionId)) {
          res.writeHead(400); res.end("session_id required"); return;
        }
        summaryFn(sessionId)
          .then((out) => {
            if (out === null) { res.writeHead(404); res.end("no summary"); return; }
            res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
            res.end(JSON.stringify({ session_id: sessionId, text: out.text, lang: out.lang }));
          })
          .catch((err: unknown) => {
            this.opts.log.warn("web:summary_error", { error: String(err).slice(0, 120) });
            res.writeHead(502); res.end("summary unavailable");
          });
      });
      return;
    }
    const voiceMatch = /^\/voice\/([A-Za-z0-9_-]{1,64})$/.exec((req.url ?? "").split("?")[0] ?? "");
    if (req.method === "GET" && voiceMatch !== null) {
      const cue = this.opts.getVoiceCue == null ? null : this.opts.getVoiceCue(voiceMatch[1] ?? "");
      if (cue === null) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("voice cue not found");
        return;
      }
      res.writeHead(200, { "content-type": "audio/wav", "cache-control": "no-store" });
      res.end(Buffer.from(cue.wav));
      return;
    }
    const staticDir = this.opts.staticDir;
    if (staticDir === undefined || (req.method !== "GET" && req.method !== "HEAD")) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    // Path-Traversal-Schutz: normalisiertes Ziel muss unter staticDir bleiben.
    const target = normalize(join(staticDir, urlPath));
    if (!target.startsWith(normalize(staticDir))) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("forbidden");
      return;
    }
    let file = target;
    if (!existsSync(file) || statSync(file).isDirectory()) {
      // SPA-Fallback: unbekannte Pfade → index.html
      file = join(staticDir, "index.html");
    }
    if (!existsSync(file)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    const mime = MIME[extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": mime, "cache-control": "no-cache" });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(readFileSync(file));
  }
}
