import { test } from "node:test";
import assert from "node:assert/strict";
import { speechLanguage } from "../src/speech-language.ts";
import { fetchKokoroWav } from "../src/tts.ts";

test("Vorlesen: Textsprache gewinnt über die UI-Sprache", () => {
  assert.equal(speechLanguage("The build is ready, and all tests passed.", "de"), "en");
  assert.equal(speechLanguage("Der Build ist fertig und die Tests sind grün.", "en"), "de");
  assert.equal(speechLanguage("All tests passed. The file is ready. `für und die`", "de"), "en");
  assert.equal(speechLanguage("VoidWarden 2.0", "en"), "en");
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
