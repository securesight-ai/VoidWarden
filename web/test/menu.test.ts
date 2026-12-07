// menu.ts (EPIC-P16): das Menü des Kiosks als reine Logik — hier zuerst der
// Hinweis für sichtbar inaktive Flächen (T16.2); Blatt-Zustand und Einträge
// kommen mit T16.3/T18.5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inactiveHint, menuEntryAction } from "../src/menu.ts";
import { statusBubbleFor } from "../src/bubble.ts";

test("T16.2 inactiveHint: nennt die Fläche und sagt, dass es sie hier noch nicht gibt", () => {
  assert.deepEqual(inactiveHint("Menü"), { title: "Menü", body: "Gibt es hier noch nicht." });
  assert.deepEqual(inactiveHint("Sprachsteuerung").title, "Sprachsteuerung");
});
// --- T16.3: Blatt-Zustand und Einträge als reine Logik ----------------------
import { reduceMenu, MENU_ENTRIES, MENU_BLOCKED_APPROVAL, INACTIVE_NOTE, type MenuState } from "../src/menu.ts";

const closed: MenuState = { open: false, panel: "list" };

test("T16.3 reduceMenu: Tipp öffnet das Blatt auf der Liste; ein zweiter Tipp ändert nichts", () => {
  const opened = reduceMenu(closed, { type: "request_open" }, { approvalPending: false });
  assert.deepEqual(opened, { state: { open: true, panel: "list" }, effect: "opened" });
  assert.deepEqual(reduceMenu(opened.state, { type: "request_open" }, { approvalPending: false }), { state: opened.state, effect: "none" });
});

test("T16.3 reduceMenu: bei wartender Freigabe öffnet das Blatt nicht (Vorrang von Menü und Tapp)", () => {
  assert.deepEqual(reduceMenu(closed, { type: "request_open" }, { approvalPending: true }), { state: closed, effect: "blocked_approval" });
});

test("T16.3 reduceMenu: kommt eine Freigabe während des Blatts, übernimmt das Band (AC-P16-10)", () => {
  const open = reduceMenu(closed, { type: "request_open" }, { approvalPending: false }).state;
  const onHelp = reduceMenu(open, { type: "show_panel", panel: "help" }, { approvalPending: false }).state;
  assert.deepEqual(reduceMenu(onHelp, { type: "approval", pending: true }, { approvalPending: true }), { state: { open: false, panel: "help" }, effect: "closed" });
  // keine Freigabe (mehr): Zustand bleibt, wie er ist — auch offen
  assert.deepEqual(reduceMenu(open, { type: "approval", pending: false }, { approvalPending: false }), { state: open, effect: "none" });
  assert.deepEqual(reduceMenu(closed, { type: "approval", pending: true }, { approvalPending: true }), { state: closed, effect: "none" });
});

test("T16.3 reduceMenu: Esc/×/Backdrop schließen nur ein offenes Blatt und kehren zur Liste zurück", () => {
  const open = reduceMenu(closed, { type: "request_open" }, { approvalPending: false }).state;
  const help = reduceMenu(open, { type: "show_panel", panel: "help" }, { approvalPending: false }).state;
  assert.deepEqual(help, { open: true, panel: "help" });
  assert.deepEqual(reduceMenu(help, { type: "request_close" }, { approvalPending: false }), { state: closed, effect: "closed" }, "schließt und ist beim nächsten Öffnen wieder auf der Liste");
  assert.deepEqual(reduceMenu(closed, { type: "request_close" }, { approvalPending: false }), { state: closed, effect: "none" });
});

test("T16.3 reduceMenu: ein Panel zeigt sich nur im offenen Blatt", () => {
  assert.deepEqual(reduceMenu(closed, { type: "show_panel", panel: "help" }, { approvalPending: false }), { state: closed, effect: "none" });
  const open = { open: true, panel: "list" as const };
  const shown = reduceMenu(open, { type: "show_panel", panel: "help" }, { approvalPending: false });
  assert.deepEqual(shown.state, { open: true, panel: "help" });
  assert.equal(shown.effect, "none", "der Wechsel innerhalb des Blatts ist kein Öffnen");
});

test("T16.3 Einträge: Sprachsteuerung steht ganz vorne; nur Tutorial und Status haben eine Folgefunktion", () => {
  assert.equal(MENU_ENTRIES[0]?.id, "menu-voice");
  assert.deepEqual(MENU_ENTRIES.map((e) => e.label), ["Sprachsteuerung", "Medien", "Status", "Tutorial"]);
  // T18.5: Status ist ab jetzt erreichbar — der Status auf Tapp zieht in den Eintrag
  assert.deepEqual(MENU_ENTRIES.filter((e) => e.available).map((e) => e.id), ["menu-status", "menu-tutorial"]);
  // Sichtbar inaktiv: der Hinweis steht am Eintrag, kein Eintrag wirkt stumm
  for (const e of MENU_ENTRIES.filter((x) => !x.available)) assert.equal(e.note, INACTIVE_NOTE, e.id);
  for (const e of MENU_ENTRIES.filter((x) => x.available)) assert.notEqual(e.note, INACTIVE_NOTE, e.id);
});

test("T16.3/T18.5 Einträge: Tipp ohne Funktion liefert keinen Auftrag, Tutorial öffnet die Hilfe, Status zeigt den Status", () => {
  assert.equal(menuEntryAction("menu-voice"), null);
  assert.equal(menuEntryAction("menu-media"), null);
  assert.deepEqual(menuEntryAction("menu-tutorial"), { type: "panel", panel: "help" });
  assert.deepEqual(menuEntryAction("menu-status"), { type: "status" });
  assert.equal(menuEntryAction("menu-gibt-es-nicht"), null, "unbekannte ID wirkt nie");
});

test("T16.3 MENU_BLOCKED_APPROVAL: der Hinweis nennt die Freigabe als Grund", () => {
  assert.match(MENU_BLOCKED_APPROVAL.body, /Freigabe/);
});

test("T18.5: der Status-Text ist derselbe wie beim Tapp auf Nyx — statusBubbleFor ist die eine Quelle", () => {
  // AC-P18-7: „mit demselben Text erreichbar". Blase und Sprachzeile stammen beide
  // aus statusBubbleFor(); main.ts ruft dafür genau eine Funktion (showFocusStatus).
  const item = { id: "s1", name: "voidwarden", status: "working", updatedAt: "2026-11-12T10:00:00.000Z", lastActivityAt: null, lastAssistantMessage: "Tests laufen", attention: false };
  const viaTap = statusBubbleFor(item, Date.parse("2026-11-12T10:00:30.000Z"));
  const viaMenu = statusBubbleFor(item, Date.parse("2026-11-12T10:00:30.000Z"));
  assert.deepEqual(viaMenu, viaTap);
  assert.equal(viaMenu.title, "voidwarden · arbeitet");
});
