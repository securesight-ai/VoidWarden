// check:golden (EPIC-P16 T16.2): die reinen Teile der Golden-Prüfung —
// Invarianten (rules.mjs) und Masken-Pixelvergleich (pixel-diff.mjs) — ohne
// Browser. Die Messung am echten Layout fährt scripts/web-golden.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { checkGeometry, MIN_CONTROL_PX } from "../scripts/golden/rules.mjs";
import { pixelDiff, neutralize } from "../scripts/golden/pixel-diff.mjs";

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
    menuBtnDisabled: false,
    shown: {},
    hidden: {},
    footerHitInTake: false,
    activeId: null,
    bubbleText: null,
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

// --- T16.3: Menü-Blatt offen/zu, Fokus-Reihenfolge, Taste bei wartender Freigabe
test("T16.3 rules: Blatt offen/zu und Fokus dort, wo die Fokus-Reihenfolge ihn haben will", () => {
  const sheet = { x: 0, y: 575, w: 412, h: 340 };
  const open = geo({ menuOpen: true, menu: sheet, activeId: "menu-tutorial" });
  assert.deepEqual(checkGeometry(open, { menuOpen: true, activeId: "menu-tutorial" }), []);
  assert.deepEqual(checkGeometry(geo(), { menuOpen: true }), ["Menü sollte offen sein, ist aber zu"]);
  assert.deepEqual(checkGeometry(open, { menuOpen: false }), ["Menü sollte zu sein, ist aber offen"]);
  assert.deepEqual(checkGeometry(open, { menuOpen: true, activeId: "menu-back" }), ["Fokus liegt auf „menu-tutorial“, erwartet „menu-back“"]);
  assert.deepEqual(checkGeometry(geo({ menuOpen: true, activeId: null }), { menuOpen: true, activeId: "menu-back" }), ["Fokus liegt auf „nichts“, erwartet „menu-back“"]);
  assert.deepEqual(checkGeometry(geo({ menuOpen: true, menu: sheet, activeId: null }), { menuOpen: true }), [], "ohne Erwartung wird der Fokus nicht gerügt");
});

test("T16.3 rules: Blatt bleibt im Viewport; bei wartender Freigabe ist die Menü-Taste inaktiv und das Blatt zu", () => {
  const open = (over) => geo({ menuOpen: true, menu: { x: 0, y: 575, w: 412, h: 340 }, ...over });
  assert.deepEqual(checkGeometry(open({ menu: { x: 0, y: 300, w: 412, h: 700 } }), { menuOpen: true }), ["Menü-Blatt ragt aus den Viewport"]);
  assert.deepEqual(checkGeometry(open({ menuBtnDisabled: true }), { menuOpen: true }), []);
  const blocked = geo({ takeOpen: false, menuBtnDisabled: true });
  assert.deepEqual(checkGeometry(blocked, { takeOpen: false, menuOpen: false, menuBtnDisabled: true }), []);
  assert.deepEqual(checkGeometry(geo({ menuBtnDisabled: false }), { menuBtnDisabled: true }), ["Menü-Taste ist aktiv, obwohl eine Freigabe wartet"]);
});

test("T16.3 rules: was ein Fall verlangt (sichtbar/verborgen) ist messbar — das Panel ersetzt die Liste", () => {
  const menuList = geo({ menuOpen: true, menu: { x: 0, y: 575, w: 412, h: 340 }, shown: { "#menu-entries": true }, hidden: { "#menu-help": true } });
  assert.deepEqual(checkGeometry(menuList, { shown: ["#menu-entries"], hidden: ["#menu-help"] }), []);
  // Blatt zeigt die Hilfe, aber die Liste ist noch da (hidden von display:flex überstimmt)
  const both = geo({ menuOpen: true, menu: { x: 0, y: 575, w: 412, h: 340 }, shown: { "#menu-help": true, "#menu-entries": true }, hidden: {} });
  assert.deepEqual(checkGeometry(both, { shown: ["#menu-help"], hidden: ["#menu-entries"] }), ["#menu-entries sollte verborgen sein, ist aber sichtbar"]);
  const neither = geo({ menuOpen: true, menu: { x: 0, y: 575, w: 412, h: 340 }, shown: {}, hidden: { "#menu-help": true, "#menu-entries": true } });
  assert.deepEqual(checkGeometry(neither, { shown: ["#menu-help"] }), ["#menu-help sollte sichtbar sein, ist aber verborgen"]);
});

test("T18.5 rules: eine Blase mit verlangtem Text ist sichtbar (Status über das Menü)", () => {
  const bubble = geo({ bubbleText: "NyxKeine Session im Fokus." });
  assert.deepEqual(checkGeometry(bubble, { bubbleIncludes: "Keine Session im Fokus." }), []);
  assert.deepEqual(checkGeometry(geo(), { bubbleIncludes: "Keine Session im Fokus." }), ["Blase zeigt nichts, erwartet wäre Text mit „Keine Session im Fokus.“"]);
  assert.deepEqual(checkGeometry(geo({ bubbleText: "Nyx liest vor …" }), { bubbleIncludes: "Keine Session im Fokus." }), ["Blase zeigt „Nyx liest vor …“, erwartet wäre Text mit „Keine Session im Fokus.“"]);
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

test("neutralize: maskierte Flächen werden schwarz — das gespeicherte Golden bleibt byte-gleich", () => {
  const a = pngFrom(4, 4, [9, 9, 9]);
  px(a, 1, 1, [200, 100, 50]);
  const out = neutralize(a, [{ x: 1, y: 1, w: 2, h: 2 }]);
  assert.deepEqual([...out.data.slice((1 * 4 + 1) * 4, (1 * 4 + 1) * 4 + 4)], [0, 0, 0, 255]);
  assert.deepEqual([...out.data.slice(0, 4)], [9, 9, 9, 255], "außerhalb der Maske bleibt alles");
  const again = neutralize(out, [{ x: 1, y: 1, w: 2, h: 2 }]);
  assert.deepEqual(again.data, out.data, "idempotent — erneutes Schreiben ändert nichts");
  assert.equal(PNG.sync.write(again).equals(PNG.sync.write(out)), true);
});

test("pixelDiff: andere Bildgröße ist ein Fehler, kein stilles Grün", () => {
  assert.throws(() => pixelDiff(pngFrom(4, 4, [0, 0, 0]), pngFrom(4, 5, [0, 0, 0])), /4×4 ≠ Referenz 4×5/);
});
