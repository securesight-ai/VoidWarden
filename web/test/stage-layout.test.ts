// BUG-0020: Layout der Bühne als reine Text-Abbildung prüfen (die Web-Tests
// sind DOM-frei, AGENTS.md) — Nyx muss quadratisch bleiben, wenn die Bühne
// flacher ist als 92 vw (Handy quer, Tablet). Die Messung am echten Layout
// übernimmt `npm run check:golden` (EPIC-P16 T16.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "../src/style.css"), "utf8");

/** Erster Regelblock eines einfachen Selektors (ohne verschachtelte Blöcke). */
function rule(selector: string): string {
  const m = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(m !== null, `Keine CSS-Regel für ${selector}`);
  return m[1] ?? "";
}

test("BUG-0020: #nyx-wrap bekommt Höhe und Breite aus derselben Begrenzung und bleibt quadratisch", () => {
  const wrap = rule("#nyx-wrap");
  assert.match(wrap, /aspect-ratio:\s*1/, "Nyx-Fläche ist quadratisch");
  assert.match(wrap, /height:\s*min\(92vw,\s*calc\(100% - [\d.]+rem\)\)/, "Höhe wird an der Bühnenhöhe gekappt (calc mit % der Bühne)");
  assert.doesNotMatch(wrap, /width:\s*min\(/, "feste Breite staucht Nyx, sobald die Bühne flacher ist als 92 vw");
  assert.match(wrap, /min-height:\s*0/, "Nyx darf schrumpfen, wenn Zeile und Satz mehr Platz brauchen");
});

test("BUG-0020: Zeile und Satz der Bühne geben ihren Platz nicht her (flex: none)", () => {
  for (const sel of ["#stage-line", "#stage-sentence"]) {
    assert.match(rule(sel), /flex:\s*none/, `${sel} muss flex: none tragen — sonst staucht Flex den Text statt Nyx`);
  }
});
