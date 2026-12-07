import { test } from "node:test";
import assert from "node:assert/strict";
import { KioskPushToTalk, type RecordingStatus } from "../src/kiosk-recording.ts";
import { MAX_KIOSK_RECORDING_MS } from "../../protocol/src/kiosk-recording.ts";

class FakeRecorder extends EventTarget {
  readonly mimeType = "audio/webm;codecs=opus";
  state = "inactive";
  start(): void {
    this.state = "recording";
  }
  stop(): void {
    this.state = "inactive";
  }
  chunk(value: string): void {
    this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob([value]) }));
  }
}

function harness(initiallyAllowed = true) {
  const recorder = new FakeRecorder();
  const frames: unknown[] = [];
  const statuses: RecordingStatus[] = [];
  let stopped = 0;
  let timer: (() => void) | null = null;
  let grant: (stream: MediaStream) => void = () => undefined;
  const stream = { getTracks: () => [{ stop: () => { stopped += 1; } }] } as unknown as MediaStream;
  const capture = new KioskPushToTalk({
    canRecord: () => initiallyAllowed,
    getStream: () => new Promise((resolve) => { grant = resolve; }),
    createRecorder: () => recorder as unknown as MediaRecorder,
    send: (frame) => { frames.push(frame); return true; },
    status: (status) => statuses.push(status),
    setTimer: (fn, delay) => {
      assert.equal(delay, MAX_KIOSK_RECORDING_MS);
      timer = fn;
      return 1 as unknown as ReturnType<typeof window.setTimeout>;
    },
    clearTimer: () => { timer = null; },
  });
  return { recorder, capture, frames, statuses, grant: () => grant(stream), timeout: () => timer?.(), stopped: () => stopped };
}

test("Push-to-Talk sends one binary recording, with a final chunk at the 30-second ceiling", async () => {
  const { recorder, capture, frames, statuses, grant, timeout, stopped } = harness();
  const opening = capture.start("en");
  grant();
  await opening;
  recorder.chunk("first");
  timeout();
  assert.equal(recorder.state, "inactive");
  recorder.chunk("final");
  recorder.dispatchEvent(new Event("stop"));
  const [start, first, final, end] = frames;
  assert.deepEqual(start, { type: "voice_start", lang: "en", mime: "audio/webm" });
  assert.equal(await (first as Blob).text(), "first");
  assert.equal(await (final as Blob).text(), "final");
  assert.deepEqual(end, { type: "voice_end", submit: true });
  assert.equal(statuses.at(-1), "submitted");
  assert.ok(stopped() > 0);
});

test("Hiding during permission or recording closes the microphone and never submits audio", async () => {
  const { capture, recorder, frames, statuses, grant, stopped } = harness();
  const pending = capture.start("de");
  capture.finish(false);
  grant();
  await pending;
  assert.equal(stopped(), 1);
  assert.deepEqual(frames, []);

  const granted = capture.start("de");
  grant();
  await granted;
  recorder.chunk("partial");
  capture.finish(false);
  recorder.chunk("too late");
  recorder.dispatchEvent(new Event("stop"));
  assert.equal(recorder.state, "inactive");
  assert.equal(frames.length, 3);
  assert.deepEqual(frames.at(-1), { type: "voice_end", submit: false });
  assert.equal(statuses.at(-1), "idle");
});

test("A recording blocked by the caller never requests the microphone", async () => {
  const { capture, frames, statuses } = harness(false);
  await capture.start("de");
  assert.deepEqual(frames, []);
  assert.deepEqual(statuses, ["unavailable"]);
});
