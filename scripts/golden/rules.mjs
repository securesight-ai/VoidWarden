/**
 * Invarianten der Golden-Prüfung des Web-Kiosks (EPIC-P16 T16.2, W11/W15) —
 * rein: Geometrie in CSS-Pixeln und Erwartung rein, Liste der Verstöße heraus.
 * Kein DOM, kein Browser; die Messung liefert scripts/web-golden.mjs.
 *
 * Gemessen wird das, was W15 verlangt: Steuerflächen ≥ 44 px, 0 Überlappungen
 * von Footer/Bühne/Band/Freigabe, nichts ragt aus dem Viewport, Nyx quadratisch.
 */

/** Kleinstmaß einer Steuerfläche (W15, AC-P16-8). */
export const MIN_CONTROL_PX = 44;

const intersects = (a, b) =>
  a !== null &&
  b !== null &&
  a.w > 0 &&
  a.h > 0 &&
  b.w > 0 &&
  b.h > 0 &&
  a.x < b.x + b.w &&
  b.x < a.x + a.w &&
  a.y < b.y + b.h &&
  b.y < a.y + a.h;

const inside = (inner, outer, tol = 1) =>
  inner.x >= outer.x - tol &&
  inner.y >= outer.y - tol &&
  inner.x + inner.w <= outer.x + outer.w + tol &&
  inner.y + inner.h <= outer.y + outer.h + tol;

const fmt = (n) => String(Math.round(n * 100) / 100);

/**
 * @param geo Messung der Seite: vw/vh/scrollW, Rechtecke {x,y,w,h} unter
 *   header/stage/nyx/line/sentence/attn/band/footer/menuBtn/take/menu,
 *   takeOpen/menuOpen (sichtbar), menuBtnDisabled, footerHitInTake,
 *   activeId (id des fokussierten Elements), buttons [{id,w,h}] (sichtbar),
 *   shown/hidden ({selektor: boolean} für die beobachteten Selektoren),
 *   bubbleText (Text der sichtbaren Blase oder null).
 * @param expect { takeOpen?, menuOpen?, activeId?, menuBtnDisabled?, shown?,
 *   hidden?, bubbleIncludes? } — was für den Fall gelten muss (shown/hidden:
 *   Selektorlisten aus geo.shown/geo.hidden); was fehlt, wird nicht gerügt.
 * @returns {string[]} Verstöße; leer = grün.
 */
export function checkGeometry(geo, expect = {}) {
  const problems = [];
  const viewport = { x: 0, y: 0, w: geo.vw, h: geo.vh };

  const btn = geo.menuBtn ?? null;
  if (btn === null) problems.push("Menü-Taste (#menu-btn) fehlt");
  else {
    if (btn.w < MIN_CONTROL_PX || btn.h < MIN_CONTROL_PX) problems.push(`Menü-Taste ${fmt(btn.w)}×${fmt(btn.h)} px < ${MIN_CONTROL_PX} px`);
    if (!inside(btn, viewport)) problems.push("Menü-Taste ragt aus den Viewport");
  }

  const footer = geo.footer ?? null;
  if (footer === null) problems.push("Footer (#footer) fehlt");
  else {
    for (const other of ["stage", "band", "nyx", "attn"]) {
      if (intersects(footer, geo[other])) problems.push(`Footer überdeckt #${other}`);
    }
    if (!inside(footer, viewport)) problems.push("Footer ragt aus den Viewport");
  }

  if (geo.scrollW > geo.vw + 1) problems.push(`Seite ist ${geo.scrollW}px breit bei ${geo.vw}px Viewport`);

  const nyx = geo.nyx ?? null;
  if (nyx === null) problems.push("Nyx (#nyx-wrap) fehlt");
  else if (Math.abs(nyx.w - nyx.h) > 1) problems.push(`Nyx ist nicht quadratisch: ${fmt(nyx.w)}×${fmt(nyx.h)} px`);

  for (const [key, sel] of [["nyx", "#nyx-wrap"], ["line", "#stage-line"], ["sentence", "#stage-sentence"]]) {
    if (geo[key] != null && geo.stage != null && !inside(geo[key], geo.stage)) problems.push(`${sel} ragt aus der Bühne`);
  }

  for (const b of geo.buttons ?? []) {
    if (b.w < MIN_CONTROL_PX || b.h < MIN_CONTROL_PX) problems.push(`Taste #${b.id} ${fmt(b.w)}×${fmt(b.h)} px < ${MIN_CONTROL_PX} px`);
  }

  if (expect.takeOpen === true) {
    if (geo.takeOpen !== true) problems.push("Freigabe sollte offen sein, ist aber zu");
    else {
      const take = geo.take ?? null;
      if (take === null || !inside(viewport, take)) problems.push("Freigabe-Fläche füllt nicht den Viewport");
      if (geo.footerHitInTake !== true) problems.push("Freigabe offen, aber der Footer ist noch erreichbar");
    }
  } else if (expect.takeOpen === false && geo.takeOpen === true) {
    problems.push("Freigabe sollte zu sein, ist aber offen");
  }

  // Menü-Blatt (EPIC-P16 T16.3): offen/zu, im Viewport, Fokus-Reihenfolge
  if (expect.menuOpen === true && geo.menuOpen !== true) problems.push("Menü sollte offen sein, ist aber zu");
  if (expect.menuOpen === false && geo.menuOpen === true) problems.push("Menü sollte zu sein, ist aber offen");
  if (geo.menuOpen === true) {
    const menu = geo.menu ?? null;
    if (menu === null || !inside(menu, viewport)) problems.push("Menü-Blatt ragt aus den Viewport");
  }
  if (expect.activeId !== undefined && (geo.activeId ?? null) !== expect.activeId) {
    problems.push(`Fokus liegt auf „${geo.activeId ?? "nichts"}“, erwartet „${expect.activeId}“`);
  }
  // Sichtbarkeit, die ein Fall verlangt (geo.shown/geo.hidden: Messung je Selektor)
  for (const sel of expect.shown ?? []) {
    if (geo.shown?.[sel] !== true) problems.push(`${sel} sollte sichtbar sein, ist aber verborgen`);
  }
  for (const sel of expect.hidden ?? []) {
    if (geo.hidden?.[sel] !== true) problems.push(`${sel} sollte verborgen sein, ist aber sichtbar`);
  }
  // Sichtbare Blase mit verlangtem Text (geo.bubbleText: null = keine Blase)
  if (expect.bubbleIncludes !== undefined) {
    const text = geo.bubbleText ?? null;
    if (text === null || !text.includes(expect.bubbleIncludes)) {
      problems.push(`Blase zeigt ${text === null ? "nichts" : `„${text}“`}, erwartet wäre Text mit „${expect.bubbleIncludes}“`);
    }
  }
  // Vorrang der Freigabe: solange eine wartet, öffnet die Taste kein Blatt
  if (expect.menuBtnDisabled !== undefined && geo.menuBtnDisabled !== expect.menuBtnDisabled) {
    problems.push(
      expect.menuBtnDisabled ? "Menü-Taste ist aktiv, obwohl eine Freigabe wartet" : "Menü-Taste ist inaktiv, obwohl keine Freigabe wartet",
    );
  }

  return problems;
}
