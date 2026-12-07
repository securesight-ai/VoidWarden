// player.ts (EPIC-P17 T17.2): Player-Karte gegen Demo-Daten — reine Sicht auf
// einen Snapshot (Titel, Position, Fortschritt, Tasten). Kein DOM, keine Uhr
// außer übergebenen Millisekunden. Wahrhaftigkeit W10: „veraltet" statt
// laufender Position (AC-P17-3), „nichts aktiv" ohne Titel (AC-P17-8).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLAYER_STALE_MS,
  PLAYER_CONTROLS,
  demoPlayerSnapshot,
  fmtPlayerClock,
  playerView,
  type DemoPlayerState,
  type PlayerSnapshot,
} from "../src/player.ts";

const NOW = Date.parse("2026-12-07T10:00:00.000Z");
const iso = (msAgo: number): string => new Date(NOW - msAgo).toISOString();

const playing = (over = {}): PlayerSnapshot => ({
  playing: true,
  title: "Neon Drift",
  artist: "Kiosk Demo",
  source: "cliamp",
  positionS: 83,
  lengthS: 225,
  volume: 40,
  updatedAt: iso(1000),
  ...over,
});

test("T17.2 fmtPlayerClock: m:ss, Stunden ab 1 h, Negatives und Unbekanntes fallen auf 0", () => {
  assert.equal(fmtPlayerClock(0), "0:00");
  assert.equal(fmtPlayerClock(83), "1:23");
  assert.equal(fmtPlayerClock(225), "3:45");
  assert.equal(fmtPlayerClock(3661), "1:01:01");
  assert.equal(fmtPlayerClock(-5), "0:00");
  assert.equal(fmtPlayerClock(Number.NaN), "0:00");
});

test("T17.2 playerView: frischer, spielender Snapshot — Titel, Zeile 2, Fortschritt, Zeiten, Lautstärke", () => {
  const v = playerView(playing(), NOW);
  assert.equal(v.empty, false);
  assert.equal(v.title, "Neon Drift");
  assert.equal(v.line2, "Kiosk Demo · cliamp");
  assert.equal(v.playPause, "pause");
  assert.equal(v.progressPct, 36.9); // 83 / 225, auf 0,1 %
  assert.equal(v.positionText, "1:23");
  assert.equal(v.lengthText, "3:45");
  assert.equal(v.volumeText, "40 %");
  assert.equal(v.stale, false);
  assert.equal(v.note, null);
});

test("T17.2 playerView: pausiert zeigt „play“, unbekannte Länge keinen Fortschritt, aber die Position", () => {
  assert.equal(playerView(playing({ playing: false }), NOW).playPause, "play");
  const stream = playerView(playing({ lengthS: null }), NOW);
  assert.equal(stream.progressPct, null);
  assert.equal(stream.lengthText, null);
  assert.equal(stream.positionText, "1:23");
  assert.equal(stream.empty, false, "ohne Länge, aber mit Titel ist etwas aktiv");
});

test("T17.2 playerView: Fortschritt wird nie negativ und nie über 100 % (W10)", () => {
  assert.equal(playerView(playing({ positionS: -30 }), NOW).progressPct, 0);
  assert.equal(playerView(playing({ positionS: 999 }), NOW).progressPct, 100);
  assert.equal(playerView(playing({ lengthS: 0, positionS: 5 }), NOW).progressPct, null, "Länge 0 teilt nicht");
});

test("T17.2 playerView: Snapshot älter als 10 s ist „veraltet“ — keine Position, kein Fortschritt (AC-P17-3)", () => {
  assert.equal(PLAYER_STALE_MS, 10_000);
  const boundary = playerView(playing({ updatedAt: iso(PLAYER_STALE_MS) }), NOW);
  assert.equal(boundary.stale, false, "genau 10 s ist noch frisch");
  const stale = playerView(playing({ updatedAt: iso(PLAYER_STALE_MS + 1) }), NOW);
  assert.equal(stale.stale, true);
  assert.equal(stale.positionText, null);
  assert.equal(stale.progressPct, null);
  assert.equal(stale.note, "veraltet");
  assert.equal(stale.title, "Neon Drift", "Titel bleibt sichtbar — nur die laufende Position ist nicht mehr belegt");
  assert.equal(stale.playPause, "pause", "der letzte belegte Zustand bleibt");
  const garbage = playerView(playing({ updatedAt: "kein-iso" }), NOW);
  assert.equal(garbage.stale, true, "unlesbare Zeit heißt veraltet, nie frisch");
});

test("T17.2 playerView: nichts aktiv — kein Titel und es spielt nichts (AC-P17-8)", () => {
  const v = playerView(playing({ playing: false, title: null, artist: null, source: null, positionS: 0, lengthS: null, volume: null }), NOW);
  assert.equal(v.empty, true);
  assert.equal(v.title, "nichts aktiv");
  assert.equal(v.line2, "");
  assert.equal(v.progressPct, null);
  assert.equal(v.volumeText, null);
  assert.equal(v.playPause, "play");
  // spielt etwas ohne Titel: nicht leer — der Titel ist nur unbekannt
  const untitled = playerView(playing({ title: null, artist: "  ", source: "" }), NOW);
  assert.equal(untitled.empty, false);
  assert.equal(untitled.title, "Titel unbekannt");
  assert.equal(untitled.line2, "");
});

test("T17.2 PLAYER_CONTROLS: fünf Handgriffe in fester Reihenfolge — Play/Pause ist eine Taste", () => {
  assert.deepEqual([...PLAYER_CONTROLS], ["previous", "toggle", "next", "volumeDown", "volumeUp"]);
});

test("T17.2 demoPlayerSnapshot: drei feste Demo-Stände, „stale“ ist zu jeder Uhr nach 2026 veraltet", () => {
  const snap = demoPlayerSnapshot("playing", NOW);
  assert.equal(typeof snap.title, "string");
  const fresh = playerView(snap, NOW + 2000);
  assert.equal(fresh.empty, false);
  assert.equal(fresh.stale, false);
  assert.equal(fresh.title, snap.title);
  const later = NOW + 365 * 86_400_000;
  assert.equal(playerView(demoPlayerSnapshot("stale", NOW), NOW).stale, true);
  assert.equal(playerView(demoPlayerSnapshot("stale", later), later).stale, true, "auch ein Jahr später");
  assert.equal(playerView(demoPlayerSnapshot("empty", NOW), NOW).empty, true);
  assert.throws(() => demoPlayerSnapshot("kaffee" as DemoPlayerState, NOW), /unbekannter Demo-Stand/, "fail loud statt geratenem Stand");
});
