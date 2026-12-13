import { test } from "node:test";
import assert from "node:assert/strict";
import { changedSessionVoice, completionPhrase, isCompletion } from "../src/voice.ts";
import { isCompletionCueCurrent } from "../src/voice_gate.ts";
import { speechName } from "../src/focus.ts";

test("Nyx erkennt einen Session-Wechsel auch wenn eine andere Session weiterarbeitet", () => {
  const working = { id: "one", status: "working", title: "Test", titleSource: "manual" };
  const stillWorking = { id: "two", status: "working" };
  assert.deepEqual(changedSessionVoice([working, stillWorking], [
    { ...working, status: "stopped" }, stillWorking,
  ]), { id: "one", status: "stopped", previous: "working", name: "Test", phrase: "Test wurde beendet." });
});

test("Nyx spricht weder beim Anlauf noch bei unverändertem Status oder unbekannten Statuswerten", () => {
  const working = { id: "one", status: "working" };
  assert.equal(changedSessionVoice([], [working]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, lastSeq: 13 }]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, status: "unknown" }]), null);
  assert.equal(changedSessionVoice([working], [{ ...working, status: "stopped", archived: true }]), null);
});

test("Session-Wechsel trägt den vorherigen Status — nur aus arbeitend oder startend ist Leerlauf ein Abschluss", () => {
  const working = { id: "one", status: "working", project: "/x/voidwarden" };
  const done = changedSessionVoice([working], [{ ...working, status: "idle" }]);
  assert.equal(done?.previous, "working");
  assert.equal(done?.status, "idle");
  const stoppedFirst = changedSessionVoice([{ ...working, status: "stopped" }], [{ ...working, status: "idle" }]);
  assert.equal(stoppedFirst?.previous, "stopped");
});

test("EPIC-P19: Abschluss ist nur der natürliche Weg in den Leerlauf — nicht nach Stopp, Parken oder Fehler", () => {
  assert.equal(isCompletion({ previous: "working", status: "idle" }), true);
  assert.equal(isCompletion({ previous: "starting", status: "idle" }), true, "kurzer Lauf zwischen zwei Polls");
  assert.equal(isCompletion({ previous: "stopped", status: "idle" }), false);
  assert.equal(isCompletion({ previous: "parked", status: "idle" }), false);
  assert.equal(isCompletion({ previous: "waiting_approval", status: "idle" }), false);
  assert.equal(isCompletion({ previous: "working", status: "error" }), false);
});

test("EPIC-P19: Abschluss-Ansage folgt der Sprache der Kurzfassung und schweigt den Inhalt nicht ein", () => {
  assert.equal(completionPhrase("voidwarden", "Der Bug ist behoben. Alle Tests sind grün.", "de"), "voidwarden ist fertig. Der Bug ist behoben. Alle Tests sind grün.");
  assert.equal(completionPhrase("voidwarden", "The build is done.", "en"), "voidwarden is done. The build is done.");
  assert.equal(completionPhrase("voidwarden", "", "de"), "voidwarden ist fertig.", "ohne sprechbaren Inhalt nur der Abschluss");
});

test("EPIC-P19: Die Kurzfassung bleibt aktuell, solange die Session wartet und keine Freigabe dazwischenkommt", () => {
  const waiting = [{ id: "one", status: "idle" }, { id: "two", status: "working" }];
  assert.equal(isCompletionCueCurrent("one", { sessions: waiting, approvalPending: false }), true, "andere Session darf weiterarbeiten");
  assert.equal(isCompletionCueCurrent("one", { sessions: waiting, approvalPending: true }), false, "Freigabe hat Vorrang");
  assert.equal(isCompletionCueCurrent("one", { sessions: [{ id: "one", status: "working" }], approvalPending: false }), false, "schon der nächste Lauf");
  assert.equal(isCompletionCueCurrent("one", { sessions: [{ id: "one", status: "idle", archived: true }], approvalPending: false }), false);
  assert.equal(isCompletionCueCurrent("one", { sessions: [], approvalPending: false }), false);
});

test("EPIC-P19: Der Name für die Stimme ist der ungekürzte Projektname, Unterstriche gesprochen", () => {
  assert.equal(speechName({ project: "/mnt/x/Echoes_of_the_void", status: "idle" }, "abcd12"), "Echoes of the void");
  assert.equal(speechName({ title: "Kurzer Titel", titleSource: "manual", adapter: "claude", status: "idle" }, "abcd12"), "Kurzer Titel");
  assert.equal(speechName({ adapter: "claude", status: "idle" }, "abcd12"), "claude abcd12");
});
