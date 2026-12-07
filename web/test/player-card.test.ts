// T17.2 (EPIC-P17): Player-Karte gegen Demo-Daten — Verdrahtung als reine
// Text-Abbildung. Die Sicht prüft player.test.ts an der reinen Logik; Geometrie
// (Tasten ≥ 44 px, Blatt im Viewport) misst `npm run check:golden`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { menuEntryAction } from "../src/menu.ts";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "../index.html"), "utf8");
const css = readFileSync(join(here, "../src/style.css"), "utf8");
const main = readFileSync(join(here, "../src/main.ts"), "utf8");
const rule = (selector: string): string => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

const card = /<div id="menu-player"[^>]*data-menu-panel="player"[^>]*hidden>([\s\S]*?)\n {6}<\/div>/.exec(html)?.[1] ?? "";

test("T17.2: Karte ist ein Panel im Blatt — Titel, Zeile 2, Fortschritt, Zeiten, fünf Bedientasten", () => {
  assert.match(html, /<div id="menu-player"[^>]*data-menu-panel="player"[^>]*hidden/);
  for (const id of ["player-title", "player-line2", "player-bar", "player-fill", "player-pos", "player-note", "player-len", "player-volume"]) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} fehlt`);
  }
  const buttons = [...card.matchAll(/<button type="button" id="([a-z-]+)" class="pbtn"/g)].map((m) => m[1]);
  assert.deepEqual(buttons, ["player-prev", "player-toggle", "player-next", "player-vol-down", "player-vol-up"]);
  for (const m of card.matchAll(/<button[^>]*aria-label="([^"]+)"/g)) assert.ok(m[1] !== "", "jede Taste hat einen Namen");
  // Sechs Tasten sind es mit „×“ des Blattes — mehr trägt die Karte nicht
  assert.equal((html.match(/<dialog id="menu"[\s\S]*?<\/dialog>/)?.[0].match(/<button\b/g) ?? []).length, 7, "×, Zurück (Tutorial) und fünf Bedientasten");
});

test("T17.2: kein Audio und kein Video am Kiosk — der Kiosk ist Fernbedienung (Out-Liste EPIC-P17)", () => {
  assert.doesNotMatch(html, /<audio\b|<video\b/i);
  const block = main.slice(main.indexOf("// --- T17.2"));
  assert.doesNotMatch(block, /new Audio\(|\.play\(\)/);
});

test("T17.2: Bedientasten ≥ 44 px (W11/W15)", () => {
  assert.match(rule("#menu .pbtn"), /min-width:\s*5\dpx/);
  assert.match(rule("#menu .pbtn"), /min-height:\s*5\dpx/);
});

test("T17.2: die Karte sendet nichts — im Demo-Modus sagt ein Tipp das, live ist sie noch nicht erreichbar", () => {
  assert.match(main, /function onPlayerControl\(/);
  const fn = main.slice(main.indexOf("function onPlayerControl("));
  const body = fn.slice(0, fn.indexOf("\n}\n"));
  assert.doesNotMatch(body, /app\.(decide|draft)|ws\.send|fetch\(/, "kein Auftrag an Companion oder Hub");
  assert.match(body, /demoDisplay === null/, "live: Hinweis statt stummer Taste");
});

test("T17.2: die Karte zeigt, was playerView ihr gibt — „veraltet“ ohne Position, „nichts aktiv“ ohne Titel", () => {
  assert.match(main, /playerView\(/);
  assert.match(main, /PLAYER_STALE_NOTE|\.note/);
  const render = main.slice(main.indexOf("function renderPlayerPanel("));
  const body = render.slice(0, render.indexOf("\n}\n"));
  assert.match(body, /player-fill/);
  assert.match(body, /player-pos/);
  assert.match(body, /player-toggle/);
  assert.match(body, /player-volume/);
});

test("T17.2: Medien öffnet die Karte nur für eine ausdrücklich gestartete Player-Demo", () => {
  assert.deepEqual(menuEntryAction("menu-media", true), { type: "panel", panel: "player" });
  assert.equal(menuEntryAction("menu-media"), null);
});
