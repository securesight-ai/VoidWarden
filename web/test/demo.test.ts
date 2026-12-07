// demo.ts (EPIC-P13 T13.1): Vorschau-Modus ?demo=<display> — jeder
// Anzeigezustand erreichbar, Bühne zeigt ihn exakt, decide bleibt gesperrt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDemoDisplay, demoStageInput, decideAllowed, DEMO_DISPLAYS, parseDemoOverlay, DEMO_OVERLAYS } from "../src/demo.ts";
import { stageView } from "../src/stage.ts";

test("T13.1 parseDemoDisplay: bekannte Zustände, fehlender/unbekannter Parameter", () => {
  assert.equal(parseDemoDisplay("?demo=idle"), "idle");
  assert.equal(parseDemoDisplay("?demo=ws_offline"), "ws_offline");
  assert.equal(parseDemoDisplay(""), null);
  assert.equal(parseDemoDisplay("?foo=1"), null);
  assert.equal(parseDemoDisplay("?demo=kaffee"), null);
});

test("T13.1 demoStageInput: stageView liefert genau den angeforderten Anzeigezustand", () => {
  for (const d of DEMO_DISPLAYS) {
    assert.equal(stageView(demoStageInput(d)).display, d, `demo-Input für ${d}`);
  }
});

test("T13.1 Demo-Modus entscheidet nie: decideAllowed nur ohne Demo", () => {
  assert.equal(decideAllowed(null), true);
  for (const d of DEMO_DISPLAYS) {
    assert.equal(decideAllowed(d), false, `decideAllowed(${d})`);
  }
});

test("T16.2 parseDemoOverlay: bekannte Ebene, fehlend, unbekannt (fail loud light)", () => {
  assert.equal(parseDemoOverlay("?demo=approval&overlay=take"), "take");
  assert.equal(parseDemoOverlay("?demo=idle"), null, "ohne overlay gibt es keine Ebene");
  assert.equal(parseDemoOverlay("?demo=idle&overlay=kaffee"), null, "unbekannte Ebene fällt auf den Live-zustand zurück, nicht auf eine geratene Ebene");
  assert.deepEqual([...DEMO_OVERLAYS], ["take", "menu", "tutorial", "player", "player-stale", "player-empty"]);
});
