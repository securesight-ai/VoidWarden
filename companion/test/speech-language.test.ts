// BUG-0022: Textsprache erkennen — Stoppwörter und Formen, nie Code, Pfade oder Namen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { languageScore, speechLanguage } from "../src/speech-language.ts";
import { fetchKokoroWav } from "../src/tts.ts";

test("Spracherkennung: deutsche und englische Agent-Meldungen", () => {
  const german = [
    "Der Build ist fertig und alle Tests sind grün.",
    "Merge-Konflikt behoben, Tests laufen wieder durch.",
    "Läuft wieder.",
    "Der WebSocket Reconnect im Kiosk ist gefixt. PR 18 wurde gemergt, alle 42 Tests sind grün.",
    "Ich habe aus dem Pixel-Art-Original einen ersten 3D-Nyx als GLB gebaut.",
    "Die offene Messung ist weiterhin blockiert, solange der Pi offline ist.",
    "Kein Fehler gefunden.",
  ];
  const english = [
    "The build is ready, and all tests passed.",
    "Merged, deployed, verified.",
    "Build passed, lint clean.",
    "The reconnect bug is fixed. A visibility change listener now detects a dead websocket.",
    "I updated the README and all tests pass.",
    "Remaining risk: the 30 s timeout on iOS Safari when the tab was backgrounded.",
    "Updated Docker, Kubernetes and Terraform configs.",
  ];
  for (const text of german) assert.equal(speechLanguage(text, "en"), "de", text);
  for (const text of english) assert.equal(speechLanguage(text, "de"), "en", text);
});

test("Spracherkennung: Code, Pfade und Bezeichner wählen die Sprache nicht", () => {
  assert.deepEqual(languageScore("42 /mnt/omarchy_data/30_repos `ERR_MODULE_NOT_FOUND` a/b/c.ts 04688b2 v6"), { de: 0, en: 0 });
  assert.equal(speechLanguage("Fixed `ws.readyState` in `web/src/app.ts` and `companion/src/web-server.ts`.", "de"), "en");
  assert.equal(speechLanguage("All tests passed. The file is ready. `für und die`", "de"), "en");
});

test("Spracherkennung: Wörter, die es in beiden Sprachen gibt, entscheiden nicht", () => {
  // `was`, `also`, `am`, `in`, `will`, `die` zählen für keine Seite.
  assert.equal(speechLanguage("Will also die am was in", "de"), "de");
  assert.equal(speechLanguage("Will also die am was in", "en"), "en");
});

test("Spracherkennung: ohne Beweis gilt die eingestellte Sprache", () => {
  for (const text of ["", "   ", "VoidWarden 2.0", "PR 18", "Ok.", "2048", "```ts\ncode\n```"]) {
    assert.equal(speechLanguage(text, "de"), "de", JSON.stringify(text));
    assert.equal(speechLanguage(text, "en"), "en", JSON.stringify(text));
  }
});

test("Spracherkennung: Großschreibung mitten im Satz deutet auf Deutsch, Eigennamen im Englischen kippen es nicht", () => {
  const score = languageScore("Ich habe den Fehler in der Datei behoben.");
  assert.ok(score.de > score.en, JSON.stringify(score));
  assert.equal(speechLanguage("Chris and Alex reviewed the Docker and Kubernetes changes yesterday.", "de"), "en");
});

test("Beide Sprachen nutzen dieselbe feste Nyx-Stimme; ein anderes Profil schlägt sichtbar fehl", async () => {
  const requests: Record<string, unknown>[] = [];
  const backend = (async (_url: unknown, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(new Uint8Array([1]), { headers: { "X-Voice": "nyx" } });
  }) as typeof fetch;
  await fetchKokoroWav("http://local/tts", "Guten Morgen", 1, 2000, backend, "de", "nyx-reference");
  await fetchKokoroWav("http://local/tts", "Good morning", 1, 2000, backend, "en", "nyx-reference");
  assert.deepEqual(requests.map(({ voice, language }) => ({ voice, language })), [
    { voice: "nyx", language: "de" }, { voice: "nyx", language: "en" },
  ]);
  const wrongBackend = (async () => new Response(new Uint8Array([1]), { headers: { "X-Voice": "another" } })) as typeof fetch;
  await assert.rejects(() => fetchKokoroWav("http://local/tts", "Hallo", 1, 2000, wrongBackend, "de", "nyx-reference"), /Nyx/);
});
