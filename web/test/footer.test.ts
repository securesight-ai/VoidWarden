// T16.2 (EPIC-P16): Footer-Leiste mit Menü-Taste als reine Text-Abbildung —
// die Web-Tests sind bewusst DOM-frei (AGENTS.md). Die Messung am echten Layout
// (≥ 44 px, 0 Überlappungen je Profil) fährt `npm run check:golden`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "../index.html"), "utf8");
const css = readFileSync(join(here, "../src/style.css"), "utf8");
const main = readFileSync(join(here, "../src/main.ts"), "utf8");

const footerHtml = /<footer id="footer">([\s\S]*?)<\/footer>/.exec(html)?.[1] ?? "";
const rule = (selector: string): string => new RegExp(`${selector}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

test("T16.2: Footer liegt im Fluss nach main und trägt genau eine Taste, die Menü-Taste", () => {
  assert.match(html, /<\/main>\s*(?:<!--[^>]*-->\s*)?<footer id="footer">/, "Footer gehört zwischen main und die Overlays");
  assert.equal((footerHtml.match(/<button\b/g) ?? []).length, 1, "eine Menü-Taste — keine zweite Fläche in der Leiste");
  assert.match(footerHtml, /<button type="button" id="menu-btn" class="fbtn"/);
  assert.match(footerHtml, /aria-label="Menü"/, "Name der Taste für Screenreader");
  assert.doesNotMatch(footerHtml, /<a\s/, "kein Link: der Kiosk verlässt sich nicht auf Navigation");
});

test("T16.2: Menü-Taste ist ≥ 44 × 44 px (W11/W15)", () => {
  assert.match(rule(".fbtn"), /min-width:\s*44px/);
  assert.match(rule(".fbtn"), /min-height:\s*44px/);
});

test("T16.2: Footer überdeckt weder Nyx noch Band — im Fluss, main bleibt der flexible Teil", () => {
  assert.doesNotMatch(rule("#footer"), /position:\s*(?:fixed|absolute|sticky)/, "Footer darf nicht über der Bühne liegen");
  assert.match(rule("#footer"), /flex:\s*none/);
  assert.match(rule("main"), /flex:\s*1/);
  // Die Freigabe bleibt oben: sie ist das Vollflächen-Overlay (BUG-0015)
  assert.match(rule("#take"), /position:\s*fixed/);
  assert.match(rule("#take"), /z-index:\s*\d+/);
});

test("T16.2: Menü-Taste ist sichtbar inaktiv, solange sie nichts öffnen kann — ein Tipp sagt warum", () => {
  // EPIC-P6 T6.8: „Flächen ohne Folgefunktion sind sichtbar inaktiv, nie stumm wirkungslos."
  // Ab T16.3 ist der einzige Grund eine wartende Freigabe (Vorrang); der Zustand setzt main.ts.
  assert.doesNotMatch(html, /id="menu-btn"[^>]*aria-disabled="true"/, "ohne Grund ist die Taste aktiv");
  assert.match(css, /\.fbtn\[aria-disabled="true"\]\s*\{/);
  assert.match(main, /\$\("menu-btn"\)\.addEventListener\("click"/);
  assert.match(main, /setAttribute\("aria-disabled"/);
});
