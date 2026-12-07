import { test } from "node:test";
import assert from "node:assert/strict";
import { changedSessionVoice } from "../src/voice.ts";

test("Nyx erkennt einen Session-Wechsel auch wenn eine andere Session weiterarbeitet", () => {
  const working = { id: "one", status: "working", title: "Test", titleSource: "manual" };
  const stillWorking = { id: "two", status: "working" };
  assert.deepEqual(changedSessionVoice([working, stillWorking], [
    { ...working, status: "stopped" }, stillWorking,
  ]), { id: "one", status: "stopped", phrase: "Test wurde beendet." });
});

test("Nyx spricht weder beim Anlauf noch bei unverändertem Status oder unbekannten Statuswerten", () => {
  const working = { id: "one", status: "working" };
  assert.equal(changedSessionVoice([], [working]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, lastSeq: 13 }]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, status: "unknown" }]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, status: "stopped", archived: true }]), null);
});
