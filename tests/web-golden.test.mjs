// check:golden (EPIC-P16 T16.2): die reinen Teile der Golden-Prüfung —
// Invarianten (rules.mjs) und Masken-Pixelvergleich (pixel-diff.mjs) — ohne
// Browser. Die Messung am echten Layout fährt scripts/web-golden.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { checkGeometry, MIN_CONTROL_PX } from "../scripts/golden/rules.mjs";
import { pixelDiff } from "../scripts/golden/pixel-diff.mjs";

/** Synthetische Geometrie eines Handy hoch (412×915) mit Footer, alles ordentlich. */
function geo(over = {}) {
  const r = (x, y, w, h) => ({ x, y, w, h });
  return {
    vw: 412,
    vh: 915,
    scrollW: 412,
    header: r(0, 0, 412, 67),
    stage: r(0, 67, 412, 515),
    nyx: r(110, 67, 192, 192),
    line: r(170, 520, 72, 23),
    sentence: r(100, 550, 212, 18),
    attn: r(0, 0, 0, 0),
    band: r(0, 582, 412, 280),
    footer: r(0, 862, 412, 53),
    menuBtn: r(312, 866, 96, 45),
    buttons: [{ id: "menu-btn", w: 96, h: 45 }],
    takeOpen: false,
    menuOpen: false,
    footerHitInTake: false,
    take: r(0, 0, 0, 0),
    menu: r(0, 0, 0, 0),
    ...over,
  };
}

test("T16.2 rules: ordentliche Geometrie hat keinen Verstoß", () => {
  assert.deepEqual(checkGeometry(geo(), { takeOpen: false }), []);
});

test("T16.2 rules: Menü-Taste unter 44 px (Breite oder Höhe) ist ein Verstoß", () => {
  assert.deepEqual(checkGeometry(geo({ menuBtn: { x: 312, y: 866, w: 43.9, h: 45 }, buttons: [] }), {}), ["Menü-Taste 43.9×45 px < 44 px"]);
  assert.deepEqual(checkGeometry(geo({ menuBtn: { x: 312, y: 866, w: 96, h: 43.5 }, buttons: [] }), {}), ["Menü-Taste 96×43.5 px < 44 px"]);
  assert.deepEqual(checkGeometry(geo({ menuBtn: { x: 312, y: 866, w: 96, h: 44 }, buttons: [] }), {}), [], "genau 44 px ist erlaubt");
  assert.equal(MIN_CONTROL_PX, 44);
});

test("T16.2 rules: Menü-Taste fehlt oder ragt aus dem Viewport", () => {
  assert.deepEqual(checkGeometry(geo({ menuBtn: null, buttons: [] }), {}), ["Menü-Taste (#menu-btn) fehlt"]);
  assert.match(checkGeometry(geo({ menuBtn: { x: 380, y: 866, w: 96, h: 45 }, buttons: [] }), {}).join(), /ragt aus den Viewport/);
});

test("T16.2 rules: Footer überdeckt weder Bühne, Band, Nyx noch Freigabe-Badge", () => {
  const overBand = geo({ footer: { x: 0, y: 583, w: 412, h: 53 } });
  assert.deepEqual(checkGeometry(overBand, {}), ["Footer überdeckt #band"]);
  const badge = { x: 336, y: 150, w: 44, h: 44 };
  assert.deepEqual(checkGeometry(geo({ attn: badge, footer: { x: 0, y: 150, w: 412, h: 53 } }), {}), ["Footer überdeckt #stage", "Footer überdeckt #nyx", "Footer überdeckt #attn"]);
});

test("T16.2 rules: Footer bleibt im Viewport, Seite wird nicht breiter als der Viewport", () => {
  assert.match(checkGeometry(geo({ footer: { x: 0, y: 880, w: 412, h: 53 } }), {}).join(), /Footer ragt aus den Viewport/);
  assert.match(checkGeometry(geo({ scrollW: 420 }), {}).join(), /420px breit bei 412px/);
});

test("T16.2 rules: Nyx quadratisch, Zeile und Satz in der Bühne (BUG-0020 bleibt geheilt)", () => {
  assert.deepEqual(checkGeometry(geo({ nyx: { x: 16, y: 67, w: 380, h: 154 } }), {}), ["Nyx ist nicht quadratisch: 380×154 px"]);
  assert.deepEqual(checkGeometry(geo({ sentence: { x: 100, y: 570, w: 212, h: 18 } }), {}), ["#stage-sentence ragt aus der Bühne"]);
  assert.deepEqual(checkGeometry(geo({ line: { x: 170, y: 520, w: 72, h: 23 }, nyx: { x: 110, y: 60, w: 192, h: 192 } }), {}), ["#nyx-wrap ragt aus der Bühne"]);
});

test("T16.2 rules: sichtbare Tasten in Footer und Menü sind ≥ 44 px", () => {
  assert.deepEqual(checkGeometry(geo({ buttons: [{ id: "menu-btn", w: 96, h: 45 }, { id: "menu-close", w: 44, h: 40 }] }), {}), ["Taste #menu-close 44×40 px < 44 px"]);
});

test("T16.2 rules: offene Freigabe liegt über dem Footer (Vorrang, AC-P16-10)", () => {
  const open = geo({ takeOpen: true, take: { x: 0, y: 0, w: 412, h: 915 }, footerHitInTake: true });
  assert.deepEqual(checkGeometry(open, { takeOpen: true }), []);
  assert.deepEqual(checkGeometry(geo({ takeOpen: true, take: { x: 0, y: 0, w: 412, h: 915 }, footerHitInTake: false }), { takeOpen: true }), ["Freigabe offen, aber der Footer ist noch erreichbar"]);
  assert.deepEqual(checkGeometry(geo({ takeOpen: true, take: { x: 0, y: 100, w: 412, h: 700 }, footerHitInTake: true }), { takeOpen: true }), ["Freigabe-Fläche füllt nicht den Viewport"]);
  assert.deepEqual(checkGeometry(geo({ takeOpen: false }), { takeOpen: true }), ["Freigabe sollte offen sein, ist aber zu"]);
  assert.deepEqual(checkGeometry(geo({ takeOpen: true }), { takeOpen: false }), ["Freigabe sollte zu sein, ist aber offen"]);
});

// --- Pixelvergleich mit Masken ----------------------------------------------
function pngFrom(w, h, fill) {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set([...fill, 255], i * 4);
  return p;
}
const px = (p, x, y, rgb) => p.data.set([...rgb, 255], (y * p.width + x) * 4);

test("pixelDiff: identische Bilder → 0; geändertes Pixel außerhalb der Maske zählt", () => {
  const a = pngFrom(4, 4, [0, 0, 0]);
  const b = pngFrom(4, 4, [0, 0, 0]);
  assert.equal(pixelDiff(a, b).ratio, 0);
  px(b, 2, 2, [255, 0, 0]);
  const d = pixelDiff(a, b);
  assert.equal(d.differing, 1);
  assert.equal(d.total, 16);
});

test("pixelDiff: Pixel in der Maske (animierter Sprite) und kleine Toleranz zählen nicht", () => {
  const a = pngFrom(4, 4, [10, 10, 10]);
  const b = pngFrom(4, 4, [10, 10, 10]);
  px(b, 0, 0, [255, 255, 255]); // in der Maske
  px(b, 3, 3, [20, 20, 25]); // Toleranz 16: nicht verschieden
  px(b, 3, 2, [40, 10, 10]); // deutlich verschieden
  const d = pixelDiff(a, b, [{ x: 0, y: 0, w: 2, h: 2 }], 16);
  assert.equal(d.total, 12);
  assert.equal(d.differing, 1);
});

test("pixelDiff: andere Bildgröße ist ein Fehler, kein stilles Grün", () => {
  assert.throws(() => pixelDiff(pngFrom(4, 4, [0, 0, 0]), pngFrom(4, 5, [0, 0, 0])), /4×4 ≠ Referenz 4×5/);
});
