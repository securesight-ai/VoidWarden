import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
import assert from "node:assert/strict";
import { isCueCurrent } from "../src/voice_gate.ts";

test("BUG-0012: state_change-Cue ist aktuell, solange der Zustand gleich bleibt", () => {
  const cue = { event: "state_change" as const, state: "listening" };
  assert.equal(isCueCurrent(cue, { state: "listening", approvalId: null }), true);
});

test("BUG-0012: state_change-Cue ist veraltet, wenn der Zustand weitergewechselt hat", () => {
  const cue = { event: "state_change" as const, state: "listening" };
  assert.equal(isCueCurrent(cue, { state: "idle", approvalId: null }), false);
  assert.equal(isCueCurrent(cue, { state: "approval_pending", approvalId: "a1" }), false);
});

test("BUG-0012: attention-Cue ist aktuell, solange dieselbe Approval offen ist", () => {
  const cue = { event: "attention" as const, state: "approval_pending", approvalId: "a1" };
  assert.equal(isCueCurrent(cue, { state: "approval_pending", approvalId: "a1" }), true);
});

test("BUG-0012: attention-Cue ist veraltet bei Entscheidung, Ablauf oder Nachfolger", () => {
  const cue = { event: "attention" as const, state: "approval_pending", approvalId: "a1" };
  assert.equal(isCueCurrent(cue, { state: "executing", approvalId: null }), false, "decided/expired");
  assert.equal(isCueCurrent(cue, { state: "approval_pending", approvalId: "a2" }), false, "neue Approval hat abgelöst");
});

test("BUG-0012-Verdrahtung: kein Cue geht ohne vorherige Aktualitätsprüfung auf den Weg", () => {
  const src = readFileSync(join(here, "../src/main.ts"), "utf8");
  const speakCue = src.slice(src.indexOf("const speakCue = "), src.indexOf("const completionAnnouncement"));
  const gate = speakCue.indexOf("if (!current())");
  const broadcast = speakCue.indexOf("broadcastVoice({ id, state, phrase, error: false })");
  assert.ok(gate > -1, "Aktualitätsprüfung fehlt");
  assert.ok(broadcast > -1, "Broadcast fehlt");
  assert.ok(gate < broadcast, "Prüfung muss vor dem Broadcast stehen");
  assert.ok(speakCue.includes("voice:skipped_stale"), "Stale-Skip-Log fehlt");
  // Vorlagen-Cue prüft Zustand und Session, Abschluss-Cue, ob dieselbe Session noch wartet.
  const maybe = src.slice(src.indexOf("const maybeSpeak = "));
  assert.ok(maybe.includes("isCueCurrent(cueRef, now)"), "Vorlagen-Cue prüft den Zustand");
  assert.ok(maybe.includes("isCompletionCueCurrent("), "Abschluss-Cue prüft die Session");
  assert.ok(!/voice\??\.speak\(/.test(maybe), "maybeSpeak synthetisiert nur über speakCue");
});
