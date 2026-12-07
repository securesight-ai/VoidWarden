// menu.ts (EPIC-P16): das Menü des Kiosks als reine Logik — hier zuerst der
// Hinweis für sichtbar inaktive Flächen (T16.2); Blatt-Zustand und Einträge
// kommen mit T16.3/T18.5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inactiveHint } from "../src/menu.ts";

test("T16.2 inactiveHint: nennt die Fläche und sagt, dass es sie hier noch nicht gibt", () => {
  assert.deepEqual(inactiveHint("Menü"), { title: "Menü", body: "Gibt es hier noch nicht." });
  assert.deepEqual(inactiveHint("Sprachsteuerung").title, "Sprachsteuerung");
});
