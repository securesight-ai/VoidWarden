import { test } from "node:test";
import assert from "node:assert/strict";
import { KioskRecording } from "../src/kiosk-recording.ts";
import { MAX_KIOSK_AUDIO_CHUNK, MAX_KIOSK_RECORDING_MS } from "../../protocol/src/kiosk-recording.ts";

test("Kiosk-Aufnahme nimmt Audio nur zwischen Start und Loslassen entgegen", () => {
  const recording = new KioskRecording();
  assert.equal(recording.append(new Uint8Array([0]), 0), false);
  assert.equal(recording.start({ type: "voice_start", lang: "en", mime: "audio/webm" }, 10), true);
  assert.equal(recording.append(new Uint8Array([1, 2]), 500), true);
  assert.equal(recording.append(new Uint8Array([3]), 1000), true);
  const completed = recording.finish(true, 1010);
  assert.equal(completed?.lang, "en");
  assert.deepEqual(completed?.audio, Buffer.from([1, 2, 3]));
  assert.equal(recording.finish(true, 1011), null);
});

test("Abbruch, Fristüberschreitung und übergroße Chunks verwerfen die Aufnahme", () => {
  const recording = new KioskRecording();
  const start = () => recording.start({ type: "voice_start", lang: "de", mime: "audio/webm" }, 0);
  assert.equal(start(), true);
  assert.equal(recording.append(new Uint8Array([1]), 20), true);
  assert.equal(recording.finish(false, 21), null);
  assert.equal(start(), true);
  assert.equal(recording.append(new Uint8Array(MAX_KIOSK_AUDIO_CHUNK + 1), 22), false);
  assert.equal(recording.finish(true, 23), null);
  assert.equal(start(), true);
  assert.equal(recording.append(new Uint8Array([1]), MAX_KIOSK_RECORDING_MS + 1001), false);
  assert.equal(recording.finish(true, MAX_KIOSK_RECORDING_MS + 1002), null);
});
