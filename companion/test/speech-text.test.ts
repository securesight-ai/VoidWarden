// Sprachfassung (EPIC-P19 T19.1): Agent-Text sprechbar machen — reine Funktionen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { leadSentences, shortVersion, speakableName, splitSentences, stripNonSpeech, toProse } from "../src/speech-text.ts";

test("toProse: Code-Blöcke, Bezeichner, Befehle und URLs verschwinden, lesbare Inline-Wörter bleiben", () => {
  const raw = "Der Bug ist behoben.\n```ts\nexport const x = foo();\n```\nUrsache war `ws.readyState` im Listener, siehe https://x.dev/a und die Funktion `summarize` sowie `npm test` und `foo(y)`.";
  assert.equal(toProse(raw), "Der Bug ist behoben. Ursache war im Listener, siehe und die Funktion summarize sowie npm test und.");
});

test("toProse: Markdown-Struktur wird zu Fließtext, Code-Bezeichner und Hashes entfallen", () => {
  const raw = "## Ergebnis\n\n- **Ursache:** `web/src/app.ts` fehlt der Fallback\n- Commit `04688b2` auf `fix/kiosk-reconnect`\n\n> Hinweis: siehe [BUG-0022](/bugs/bug-0022)\n\nDer Checkout unter /mnt/omarchy_data/30_repos/arch/AncientVoid hängt hinter main.";
  assert.equal(toProse(raw), "Ursache: fehlt der Fallback Commit Hinweis: siehe BUG-0022 Der Checkout hängt hinter main.");
});

test("toProse: Befehlsfragmente mitsamt Präposition entfallen — der gemessene Auslöser für Akzent-Kippen", () => {
  assert.equal(toProse("alle 42 Tests in npm test und npm run lint sind grün."), "alle 42 Tests sind grün.");
  assert.equal(toProse("Läuft lokal mit pnpm dev und wird per git push ausgeliefert."), "Läuft lokal und wird ausgeliefert.");
  // Gewöhnliche Wörter sind keine Werkzeuge.
  assert.equal(toProse("Make sure the node is green and we go test it."), "Make sure the node is green and we go test it.");
  // Als Subjekt bleibt ein Befehl stehen: „npm test ist grün" ist eine natürliche Aussage.
  assert.equal(toProse("Danach laufen npm test und die Simulation weiter."), "Danach laufen npm test und die Simulation weiter.");
  assert.equal(toProse("Der Bug ist behoben. `npm test` ist grün."), "Der Bug ist behoben. npm test ist grün.");
});

test("toProse: hunderte Befehlsoptionen bleiben ein Befehl", () => {
  assert.equal(toProse(`Tests mit npm${" --a-b".repeat(300)}) sind grün.`), "Tests sind grün.");
});

test("toProse: Denk-Blöcke, Tags, Emoji und Erwähnungen entfallen", () => {
  assert.equal(toProse("<think>irgendwas</think>Die Antwort ist 42. 🎯 Danke @jan!"), "Die Antwort ist 42. Danke!");
  assert.equal(toProse("Ergebnis steht, siehe <b>Details</b> und </summ"), "Ergebnis steht, siehe Details und");
});

test("toProse: Auszeichnung ja, Bestandteile von Wörtern nein", () => {
  assert.equal(toProse("Siehe _direkt_ da und omarchy_data sowie a_b_c."), "Siehe direkt da und sowie.");
  assert.equal(toProse("und/oder sowie de/en bleiben, apps/hub/src nicht."), "und/oder sowie de/en bleiben, nicht.");
  assert.equal(toProse("Der Commit 04688b2 und die UUID 3d315177-a344-4afd-9afb-217f4c5cf709 am 2026-12-13."), "Der Commit und die UUID am.");
  assert.equal(toProse("Es waren 42 Tests, 331 Commits und Version v6 mit 2048 px."), "Es waren 42 Tests, 331 Commits und Version mit 2048 px.");
});

test("stripNonSpeech: behält Zeilen und Großschreibung für die Spracherkennung", () => {
  const raw = "Ich habe den Fehler behoben.\n**Ursache:** `a.ts` war leer.\nZweite Zeile.";
  const [first = "", second = "", third = ""] = stripNonSpeech(raw).split("\n");
  assert.equal(first, "Ich habe den Fehler behoben.");
  assert.equal(second.replace(/[ \t]+/g, " ").trim(), "**Ursache:** war leer.");
  assert.equal(third, "Zweite Zeile.");
});

test("splitSentences: Abkürzungen und Dezimalzahlen beenden keinen Satz", () => {
  assert.deepEqual(splitSentences("Das dauert ca. 2,5 s bzw. z. B. länger. Danach ist fertig."), [
    "Das dauert ca. 2,5 s bzw. z. B. länger.",
    "Danach ist fertig.",
  ]);
  assert.deepEqual(splitSentences("Es passt. „Alles grün“, sagte sie! Wirklich?"), ["Es passt.", "„Alles grün“, sagte sie!", "Wirklich?"]);
  assert.deepEqual(splitSentences(""), []);
});

test("leadSentences: ganze Sätze bis zum Limit, nie mitten im Wort", () => {
  const prose = "Der Build ist fertig. Alle Tests laufen grün. Der Dienst wurde neu gestartet und wartet auf Eingaben.";
  assert.equal(leadSentences(prose, 200), prose);
  assert.equal(leadSentences(prose, 46), "Der Build ist fertig. Alle Tests laufen grün.");
  assert.equal(leadSentences(prose, 46, 1), "Der Build ist fertig.");
  assert.equal(leadSentences("Ein sehr sehr langer erster Satz ohne Punkt der einfach nicht enden will", 20), "Ein sehr sehr…");
  assert.equal(leadSentences("", 100), "");
});

test("shortVersion: nutzt die eigene Zusammenfassung des Agenten, sonst den Einstieg", () => {
  const withSummary = "## Summary\nAll tests pass.\n\n## Changes\n- a\n- b\n\n## Notes\nLong text.";
  assert.equal(shortVersion(withSummary), "All tests pass.");
  assert.equal(shortVersion("**Ergebnis:**\nDer Bug ist behoben.\n\n**Details:**\nSehr viel Text."), "Der Bug ist behoben.");
  assert.equal(shortVersion("**Summary:** All tests pass.\n\n**Changes:** a, b, c"), "All tests pass.");
  const longDetails = "Hier stehen sehr viele Details, die niemand vorgelesen bekommen muss, weil sie einfach viel zu lang sind und weit über die Grenze hinausgehen, obwohl sie eigentlich ganz interessant sein könnten.";
  assert.equal(shortVersion(`Der Bug ist behoben.\n\n## Details\n${longDetails}`, 80), "Der Bug ist behoben.");
});

test("shortVersion: überspringt Zeilen, die überwiegend aus Code bestehen", () => {
  const raw = "Fix in `a/b/c.ts`: `x = foo(y)` und `z`:\n```\ncode\n```\nAlle Tests sind grün und der Lint läuft durch.";
  assert.equal(shortVersion(raw), "Alle Tests sind grün und der Lint läuft durch.");
});

test("shortVersion: höchstens zwei Sätze und innerhalb des Limits", () => {
  const raw = "Erster Satz. " + "Zweiter sehr langer Satz über Dinge. ".repeat(8);
  const short = shortVersion(raw, 120);
  assert.equal(short, "Erster Satz. Zweiter sehr langer Satz über Dinge.");
  assert.ok(short.length <= 120);
  assert.ok(/[.!?…]$/.test(short), "endet auf Satzzeichen");
});

test("shortVersion: nur Code oder leer ergibt leere Kurzfassung", () => {
  assert.equal(shortVersion("```\ncode\n```"), "");
  assert.equal(shortVersion(""), "");
  assert.equal(shortVersion("   \n  "), "");
  assert.equal(shortVersion("3d315177-a344-4afd-9afb-217f4c5cf709 04688b2 2026-12-13"), "");
  assert.equal(shortVersion("3d315177-a344-4afd-9afb-217f4c5cf709"), "");
});

test("toProse: Präpositionen ohne Bezug entfallen mit dem Code-Wort", () => {
  assert.equal(toProse("Ich habe den Fehler in `web/src/app.ts` behoben."), "Ich habe den Fehler behoben.");
  assert.equal(toProse("Der Token liegt unter ~/.config/voidwarden/config.json."), "Der Token liegt.");
  // Am Satzanfang bleibt die Präposition stehen.
  assert.equal(toProse("In `a.ts` stand der Fehler."), "In stand der Fehler.");
});

test("toProse: Bindestrich-Wörter verlieren nur ihre Code-Teile", () => {
  assert.equal(toProse("einen ersten 3D-Nyx als GLB gebaut, im v6-Release (PR 45, 5e998b8)"), "einen ersten 3D-Nyx als GLB gebaut, im Release PR 45");
});

test("shortVersion: Absätze sind Aussagen mit Satzgrenze, Zeilenumbrüche im Satz nicht", () => {
  assert.equal(shortVersion("Hier ist der Fix:\n```ts\ncode\n```\nBitte testen."), "Hier ist der Fix. Bitte testen.");
  const wrapped = "Die Ursache war ein fehlender Listener,\nsodass der Reconnect nie lief. Der Build ist sonst grün.";
  assert.equal(shortVersion(wrapped), "Die Ursache war ein fehlender Listener, sodass der Reconnect nie lief. Der Build ist sonst grün.");
});

test("speakableName: Unterstriche werden gesprochen, nicht buchstabiert", () => {
  assert.equal(speakableName("Echoes_of_the_void"), "Echoes of the void");
  assert.equal(speakableName("voidwarden"), "voidwarden");
});
