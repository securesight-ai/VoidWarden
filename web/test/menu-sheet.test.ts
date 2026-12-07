// T16.3 (EPIC-P16): Menü-Blatt — Verdrahtung als reine Text-Abbildung (die
// Web-Tests sind DOM-frei, AGENTS.md). Zustand und Einträge prüft menu.test.ts
// an der reinen Logik; Geometrie, Fokus und Esc misst `npm run check:golden`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "../index.html"), "utf8");
const css = readFileSync(join(here, "../src/style.css"), "utf8");
const main = readFileSync(join(here, "../src/main.ts"), "utf8");
const rule = (selector: string): string => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

test("T16.3: Blatt ist ein modaler Dialog: Schließen-Taste, Einträge, Tutorial-Panel, Hinweiszeile", () => {
  assert.match(html, /<dialog id="menu" aria-labelledby="menu-title">/);
  assert.match(html, /<button type="button" id="menu-close"[^>]*aria-label="Schließen"/);
  assert.match(html, /<nav id="menu-entries"[^>]*aria-label="Menü"/);
  assert.match(html, /<div id="menu-help"[^>]*hidden/);
  // Fokus-Ziel des Panels ist seine Überschrift (kein Scrollen nach unten nötig)
  assert.match(html, /<h3 id="menu-help-title" tabindex="-1" data-menu-autofocus>/);
  assert.match(html, /<button type="button" id="menu-back" class="fbtn">Zurück<\/button>/);
  assert.match(html, /<p id="menu-note"[^>]*role="status"[^>]*hidden/);
  assert.doesNotMatch(html, /<input\b|<textarea\b/i, "keine Texteingabe am Kiosk (ADR-0012)");
});

test("T16.3: Einträge und Schließen sind ≥ 44 px; das Blatt sitzt unten über der Leiste", () => {
  assert.match(rule("#menu .entry"), /min-height:\s*5\dpx/);
  assert.match(rule("#menu .x"), /width:\s*44px/);
  assert.match(rule("#menu .x"), /height:\s*44px/);
  assert.match(rule("#menu"), /position:\s*fixed/);
  assert.match(rule("#menu"), /inset:\s*auto 0 0/, "nur unten verankert: das Blatt ist so hoch wie sein Inhalt");
  assert.match(rule("#menu"), /margin:\s*0 auto/);
  assert.match(css, /#menu::backdrop\s*\{[^}]*rgba\(0,\s*0,\s*0,\s*\.72\)/, "Backdrop wie die Freigabe (#take)");
});

test("T16.3: die Liste lässt sich verbergen — display:flex überstimmt hidden ohne eigene Regel", () => {
  assert.match(css, /#menu \[data-menu-panel\]\[hidden\]\s*\{\s*display:\s*none !important;/);
  assert.match(main, /querySelectorAll<HTMLElement>\("\[data-menu-panel\]"\)/);
  assert.match(main, /panel\.hidden = !open \|\| panel\.dataset\.menuPanel !== menuState\.panel/);
});

test("T16.3: sichtbar inaktive Einträge sind am Ton erkennbar und nicht im Tab-Lauf", () => {
  assert.match(css, /#menu \.entry\[aria-disabled="true"\]\s*\{/);
  assert.match(main, /b\.tabIndex = -1/);
});

test("T16.3: Menü-Taste ist der Dialog-Auslöser; Blatt öffnet modal, Esc/×/Backdrop schließen, Fokus kehrt zurück", () => {
  assert.match(html, /id="menu-btn"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /id="menu-btn"[^>]*aria-controls="menu"/);
  assert.match(html, /id="menu-btn"[^>]*aria-expanded="false"/);
  assert.match(main, /menuDispatch\(\{ type: "request_open" \}\)/);
  assert.match(main, /\.showModal\(\)/);
  // Esc schließt nativ (cancel → close); jeder Schließgrund läuft über das close-Ereignis
  assert.match(main, /addEventListener\("cancel", \(ev\) => \{\s*ev\.preventDefault\(\);\s*menuDispatch\(\{ type: "request_close" \}\);/);
  assert.match(main, /if \(!menuDialog\(\)\.open\) menuDispatch\(\{ type: "request_close" \}\)/);
  assert.match(main, /\$\("menu-close"\)\.addEventListener\("click"/);
  // Fokus kehrt zur Menü-Taste zurück — außer die Freigabe hat das Blatt geschlossen: dann zum Badge
  assert.match(main, /\(event\.type === "approval" \? \$\("attn"\) : \$\("menu-btn"\)\)\.focus\(\)/);
  assert.match(main, /menuFocusTarget\(\)\?\.focus\(\)/);
  // Fokus-Reihenfolge: Liste → erster Eintrag mit Funktion, Panel → markiertes Ziel
  assert.match(main, /#menu-entries \.entry:not\(\[aria-disabled='true'\]\)/);
  assert.match(main, /data-menu-autofocus/);
  // Tab bleibt im Blatt (Umschalten am Ende/anfang), inaktive Einträge sind nicht dabei
  assert.match(main, /addEventListener\("keydown", \(ev\) => \{\s*if \(ev\.key !== "Tab"\) return;/);
  assert.match(main, /function menuFocusables\(\)/);
  assert.match(main, /getAttribute\("aria-disabled"\) !== "true" && el\.tabIndex >= 0/);
});

test("T16.3: Freigabe hat Vorrang — Taste inaktiv bei wartender Freigabe, Blatt schließt bei neuer", () => {
  assert.match(main, /renderMenuButton\(\)/);
  assert.match(main, /setAttribute\("aria-disabled", String\(currentApproval !== null\)\)/);
  assert.match(main, /menuDispatch\(\{ type: "approval", pending: true \}\)/);
  assert.match(main, /menuDispatch\(\{ type: "approval", pending: false \}\)/);
  assert.match(main, /MENU_BLOCKED_APPROVAL/);
  assert.match(main, /reduceMenu\(/);
});

test("T16.3: Einträge kommen aus MENU_ENTRIES; ohne Funktion gibt es einen Hinweis im Blatt, nie einen Auftrag", () => {
  assert.match(main, /for \(const e of MENU_ENTRIES\)/);
  assert.match(main, /menuEntryAction\(/);
  assert.match(main, /showMenuNote\(/);
  assert.match(main, /\$\("menu-back"\)\.addEventListener\("click", \(\) => menuDispatch\(\{ type: "show_panel", panel: "list" \}\)\)/);
});
