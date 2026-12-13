// EPIC-P19: Tipp auf Nyx liest die Kurzfassung der letzten Nachricht statt der ganzen Nachricht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSummary, speechFrom } from "../src/summary.ts";

const here = dirname(fileURLToPath(import.meta.url));
const main = readFileSync(join(here, "../src/main.ts"), "utf8");

test("parseSummary: nur eine vollständige Antwort ist eine Kurzfassung", () => {
  assert.deepEqual(parseSummary({ session_id: "s1", text: "Der Bug ist behoben.", lang: "de" }), { session_id: "s1", text: "Der Bug ist behoben.", lang: "de" });
  assert.equal(parseSummary({ session_id: "s1", text: 42, lang: "de" }), null);
  assert.equal(parseSummary({ session_id: "s1", text: "ok", lang: "fr" }), null);
  assert.equal(parseSummary(null), null);
  assert.equal(parseSummary("text"), null);
});

test("speechFrom: Kurzfassung mit Name, in ihrer Sprache — nicht die ganze Nachricht", () => {
  assert.deepEqual(speechFrom("voidwarden", { session_id: "s", text: "Der Bug ist behoben.", lang: "de" }, "Der Bug ist behoben. Ursache war … noch 3.000 Zeichen …", "de"), {
    text: "voidwarden. Der Bug ist behoben.",
    bubble: "Der Bug ist behoben.",
    lang: "de",
  });
  assert.equal(speechFrom("voidwarden", { session_id: "s", text: "All tests pass.", lang: "en" }, "…", "de").lang, "en");
});

test("speechFrom: ohne Kurzfassung kommt der Statustext — nie Stille", () => {
  assert.deepEqual(speechFrom("voidwarden · arbeitet", null, "seit 5 min", "de"), { text: "voidwarden · arbeitet. seit 5 min", bubble: "seit 5 min", lang: "de" });
  assert.deepEqual(speechFrom("voidwarden", { session_id: "s", text: "", lang: "de" }, "Keine Zusammenfassung verfügbar.", "de"), {
    text: "voidwarden. Keine Zusammenfassung verfügbar.",
    bubble: "Keine Zusammenfassung verfügbar.",
    lang: "de",
  });
});

test("Verdrahtung: Kopf und Körper holen die Kurzfassung je Session und sprechen sie", () => {
  assert.match(main, /fetch\("\/summary"/);
  const head = main.slice(main.indexOf("async function speakLastMessage"), main.indexOf("function showFocusStatus(): void"));
  assert.match(head, /fetchSummary\(focus\.id\)/, "Kopf-Tipp fragt die Kurzfassung der Fokus-Session ab");
  assert.match(head, /speechFrom\(/);
  const body = main.slice(main.indexOf("async function speakFocusStatus"), main.indexOf("// T11.13: Double-Tap"));
  assert.match(body, /fetchSummary\(focusItem\.id\)/, "Körper-Tipp fragt die Kurzfassung der Fokus-Session ab");
  assert.match(body, /speechFrom\(item\.title/);
  // Die ganze Nachricht wird nur noch angezeigt, nicht mehr vorgelesen.
  assert.ok(!/speakText\(msg, msg\)/.test(main), "ganze Nachricht darf nicht mehr direkt vorgelesen werden");
});
