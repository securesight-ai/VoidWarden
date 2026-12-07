// T18.5 (EPIC-P18, zweiter Teil): Der Status auf Tapp zieht in den Menü-Eintrag
// „Status“ — Verdrahtung als Text-Abbildung. Der Tapp auf Nyx behält bis T18.1
// sein Verhalten; beide Wege rufen dieselbe Funktion (AC-P18-7: derselbe Text).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const main = readFileSync(join(here, "../src/main.ts"), "utf8");
const count = (re: RegExp): number => [...main.matchAll(re)].length;

test("T18.5: Blase und Sprachzeile des Status kommen aus einer Funktion, Tapp und Menü rufen sie", () => {
  assert.equal(count(/function showFocusStatus\(\): void/g), 1, "genau eine Definition");
  assert.equal(count(/showFocusStatus\(\);/g), 2, "zwei Aufrufer: der Tipp auf Nyx und der Menü-Eintrag");
  assert.equal(count(/speakFocusStatus\(/g), 2, "speakFocusStatus wird nur von showFocusStatus gerufen (Definition + Aufruf)");
});

test("T18.5: Menü-Eintrag „Status“ schließt das Blatt und zeigt den Status — kein Panel, kein Auftrag an den Hub", () => {
  const tap = /function menuEntryTap\(id: string\): void \{([\s\S]*?)\n\}/.exec(main)?.[1] ?? "";
  assert.match(tap, /action\.type === "status"/);
  assert.match(tap, /menuDispatch\(\{ type: "request_close" \}\);\s*showFocusStatus\(\);/, "erst schließen (die Blase läge sonst hinter dem Blatt), dann der Status");
  assert.doesNotMatch(tap, /app\.decide|app\.draft|ws\.send/, "Status ist lesen, nie ein Auftrag");
});

test("T18.5: der Tipp auf Nyx zeigt weiter den Status (bis ADR-0015/T18.1 den Tipp ersetzt)", () => {
  assert.match(main, /\$\("stage"\)\.addEventListener\("click"/);
  const stageTap = /\$\("stage"\)\.addEventListener\("click", \(ev: MouseEvent\) => \{([\s\S]*?)\n\}\);/.exec(main)?.[1] ?? "";
  assert.match(stageTap, /showFocusStatus\(\);/);
});
