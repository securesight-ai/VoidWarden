// Integration (EPIC-P19): echter Companion gegen Fake-Hub und Fake-TTS. Belegt die Kette
// Session-Wechsel working → idle → Volltext der letzten Nachricht → Kurzfassung → erkannte
// Sprache → Synthese → voice-Frame, sowie den Stale-Schutz. Echte Zeit nur für den Poll.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryLink } from "../src/link.ts";
import { startCompanion } from "../src/main.ts";
import type { WebServerFrame } from "../src/web-server.ts";

const A = "aaaaaa11-0000-4000-8000-000000000001";
const WAV = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
const LOG = join(process.cwd(), "data", "logs", "companion.jsonl");
const WORKING = "voidwarden arbeitet jetzt.";

interface Session {
  id: string;
  status: string;
  project?: string;
  lastSeq?: number;
  updatedAt: string;
}

type VoiceFrame = Extract<WebServerFrame, { type: "voice" }>;

async function until(pred: () => boolean, what: string, ms = 6000): Promise<void> {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) assert.fail(`Timeout: ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function listen(server: Server): Promise<number> {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return (server.address() as { port: number }).port;
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((r) => server.close(() => r()));
}

function countLogged(marker: string): number {
  try {
    return readFileSync(LOG, "utf8").split("\n").filter((line) => line.includes(marker)).length;
  } catch {
    return 0;
  }
}

test("Abschluss: working → idle liest die Kurzfassung der letzten Nachricht in ihrer Sprache", { timeout: 30_000 }, async () => {
  const session: Session = { id: A, status: "working", project: "/work/voidwarden", lastSeq: 3, updatedAt: new Date().toISOString() };
  let eventsFail = false;
  let events: unknown[] = [
    {
      seq: 3,
      type: "assistant",
      summary: "Der Bug ist behoben. `npm test` ist gr…",
      payload: { text: "## Ergebnis\nDer Bug ist behoben. `npm test` ist grün.\n\n## Details\nHier stehen viele Details über die Ursache, die niemand vorgelesen bekommen muss." },
    },
  ];
  const hub = createServer((req, res) => {
    const url = req.url ?? "";
    res.setHeader("content-type", "application/json");
    if (url.includes("/events")) {
      if (eventsFail) res.statusCode = 500;
      res.end(eventsFail ? "{}" : JSON.stringify(events));
    }
    else if (url.startsWith("/api/sessions")) res.end(JSON.stringify([session]));
    else if (url.startsWith("/api/approvals")) res.end("[]");
    else if (url.startsWith("/api/notifications")) res.end('{"items":[]}');
    else res.end("{}");
  });
  const ttsBodies: Array<Record<string, unknown>> = [];
  let holdNext = false;
  let held: ServerResponse | null = null;
  const tts = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => {
      body += c.toString("utf8");
    });
    req.on("end", () => {
      ttsBodies.push(JSON.parse(body) as Record<string, unknown>);
      if (holdNext) {
        holdNext = false;
        held = res;
        return;
      }
      res.end(Buffer.from(WAV));
    });
  });
  const hubPort = await listen(hub);
  const ttsPort = await listen(tts);
  const webProbe = createServer();
  const webPort = await listen(webProbe);
  await close(webProbe);
  const dir = mkdtempSync(join(tmpdir(), "vw-voice-"));
  writeFileSync(join(dir, "t.token"), "x\n", { mode: 0o600 });
  writeFileSync(
    join(dir, "c.json"),
    JSON.stringify({
      hub: { url: `http://127.0.0.1:${hubPort}`, tokenFile: join(dir, "t.token") },
      serial: { path: "/dev/none", baud: 921600 },
      poll: { intervalMs: 250 },
      ui: { chatter: { enabled: false, minGapS: 90, jitterS: 60 } },
      web: { enabled: true, port: webPort, host: "127.0.0.1" },
      voice: { enabled: true, url: `http://127.0.0.1:${ttsPort}/tts`, speed: 1, pitchSemitones: 0, tempo: 1, timeoutMs: 5000 },
    }),
  );
  process.env["VOIDWARDEN_SOCK"] = join(dir, "v.sock");
  const [companionSide, device] = MemoryLink.pair();
  await device.open();
  const staleBefore = countLogged("voice:skipped_stale");
  const companion = await startCompanion({ configPath: join(dir, "c.json"), linkOverride: companionSide });
  const frames: WebServerFrame[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${webPort}/ws`);
  ws.addEventListener("message", (ev) => frames.push(JSON.parse(String(ev.data)) as WebServerFrame));
  try {
    await until(() => frames.some((f) => f.type === "snapshot"), "snapshot");
    const setStatus = (status: string): void => {
      session.status = status;
      session.updatedAt = new Date().toISOString();
    };
    const voices = (from = 0): VoiceFrame[] =>
      frames.slice(from).filter((f): f is VoiceFrame => f.type === "voice");
    const awaitPhrase = (from: number, prefix: string): Promise<VoiceFrame> =>
      until(() => voices(from).some((f) => f.phrase.startsWith(prefix)), `Ansage „${prefix}“`).then(
        () => voices(from).find((f) => f.phrase.startsWith(prefix)) as VoiceFrame,
      );
    const nextRun = async (): Promise<number> => {
      const from = frames.length;
      setStatus("working");
      await awaitPhrase(from, WORKING);
      return frames.length;
    };

    // 1) Natürlicher Abschluss: Kurzfassung statt ganzer Nachricht, Synthese auf Deutsch.
    setStatus("idle");
    const german = await awaitPhrase(0, "voidwarden ist fertig. Der Bug ist behoben.");
    assert.equal(german.phrase, "voidwarden ist fertig. Der Bug ist behoben. npm test ist grün.");
    assert.equal(german.state, "idle");
    assert.equal(german.error, false);
    assert.equal(ttsBodies.at(-1)?.language, "German");
    assert.equal(ttsBodies.at(-1)?.text, german.phrase);

    // 2) Nächster Lauf mit englischer Nachricht: Ansage und Synthese auf Englisch.
    let from = await nextRun();
    events = [{ seq: 5, type: "assistant", summary: "All tests pass.", payload: { text: "All tests pass. Lint is clean." } }];
    session.lastSeq = 5;
    setStatus("idle");
    const english = await awaitPhrase(from, "voidwarden is done.");
    assert.equal(english.phrase, "voidwarden is done. All tests pass. Lint is clean.");
    assert.equal(ttsBodies.at(-1)?.language, "English");

    // 3) Lauf ohne neue Nachricht: nur der Abschluss — nichts Erfundenes.
    from = await nextRun();
    setStatus("idle");
    await awaitPhrase(from, "voidwarden ist fertig.");
    assert.ok(voices(from).every((f) => f.phrase === "voidwarden ist fertig."), "keine wiederaufgewärmte Kurzfassung");

    // 4) Arbeitet schon wieder, bevor die Stimme fertig ist: keine veraltete Ansage.
    from = await nextRun();
    events = [{ seq: 7, type: "assistant", summary: "Zweiter Fix ist drin.", payload: { text: "Zweiter Fix ist drin." } }];
    session.lastSeq = 7;
    holdNext = true;
    setStatus("idle");
    await until(() => held !== null, "Synthese wird gehalten");
    setStatus("working");
    // Erst wenn der Companion den neuen Lauf gesehen hat, ist die Kurzfassung veraltet.
    await until(() => frames.slice(from).some((f) => (f.type === "state_change" || f.type === "snapshot") && f.state === "listening"), "neuer Lauf sichtbar");
    const released = frames.length;
    (held as ServerResponse | null)?.end(Buffer.from(WAV));
    held = null;
    // Die nächste Synthese ist erst dran, nachdem über die gehaltene entschieden wurde.
    await awaitPhrase(released, WORKING);
    await until(() => countLogged("voice:skipped_stale") > staleBefore, "Stale-Log");
    assert.ok(!voices(from).some((f) => f.phrase.includes("Zweiter Fix")), "veraltete Kurzfassung wurde nicht ausgesprochen");

    // 5) Nachricht nicht lesbar: nur der Abschluss, der Grund im Log — nie stille.
    // (Der Lauf aus Schritt 4 endet vorher; seine Nachricht war schon Anlass einer Kurzfassung.)
    setStatus("idle");
    await awaitPhrase(frames.length, "voidwarden ist fertig.");
    from = await nextRun();
    const failBefore = countLogged("voice:completion_message_error");
    eventsFail = true;
    setStatus("idle");
    await awaitPhrase(from, "voidwarden ist fertig.");
    await until(() => countLogged("voice:completion_message_error") > failBefore, "Fehler-Log für den Nachrichtentext");
    assert.ok(voices(from).every((f) => f.phrase === "voidwarden ist fertig."), "ohne Nachrichtentext nur der Abschluss");
    eventsFail = false;
  } finally {
    ws.close();
    await companion.stop();
    await close(hub);
    await close(tts);
    rmSync(dir, { recursive: true, force: true });
  }
});
