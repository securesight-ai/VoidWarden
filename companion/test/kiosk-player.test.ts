import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { KioskPlayer } from "../src/kiosk-player.ts";

test("Player lesend, Befehl nur nach explizitem Aufruf, Zustand erst danach vom Hub", async () => {
  const calls: string[] = [];
  let playing = true;
  const remote: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push(path);
    if (path.endsWith("/call")) {
      assert.deepEqual(JSON.parse(String(init?.body)), { op: "toggle" });
      playing = false;
      return Response.json({ ok: true });
    }
    return Response.json({
      status: { status: "running", capabilities: ["toggle"], device: "ok" },
      snapshot: { state: playing ? "playing" : "paused", position: 83, duration: 225, volume: -20, track: { title: "Test", artist: "Demo" } },
    });
  };
  const now = Date.parse("2026-12-08T00:00:00.000Z");
  const client = new KioskPlayer("http://broker.local", remote, () => now);
  const [a, b] = await Promise.all([client.read(), client.read()]);
  assert.deepEqual(calls, ["/api/player"]);
  assert.deepEqual(a, b);
  const read = (file: string): unknown => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8")) as unknown;
  const validate = new Ajv({ allowUnionTypes: true }).compile(read("../../protocol/schema/http/kiosk-player.schema.json") as object);
  assert.equal(validate(a), true);
  assert.deepEqual(a, read("../../protocol/fixtures/http/kiosk-player.valid.json"));
  assert.equal(validate({ ...a, controls: ["paste"] }), false);
  assert.equal(a.snapshot?.playing, true);
  assert.equal(a.snapshot?.positionS, 83);
  assert.equal(a.snapshot?.volume, 10);
  assert.equal((await client.call("toggle")).snapshot?.playing, false);
  assert.deepEqual(calls, ["/api/player", "/api/player/call", "/api/player"]);
});

test("Playerfehler bleibt sichtbar und liefert keinen erfundenen Snapshot", async () => {
  const unavailable: typeof fetch = async () => new Response(null, { status: 503 });
  const result = await new KioskPlayer("http://broker.local", unavailable).read();
  assert.equal(result.snapshot, null);
  assert.equal(result.issue, "unreachable");
});
