#!/usr/bin/env node
/**
 * check:golden (EPIC-P16 T16.2, W11/W15) — Golden-Bilder des Web-Kiosks je Profil.
 *
 * Rendert den Kiosk im Demo-Modus (`?demo=<zustand>&overlay=<ebene>`) in drei
 * Profilen (Handy hoch, Handy quer, Tablet) mit Playwright, prüft die Geometrie
 * (scripts/golden/rules.mjs: Steuerflächen >= 44 px, 0 Überlappungen, Vorrang der
 * Freigabe) und vergleicht das Bild maskiert mit den abgelegten Goldens unter
 * docs/golden/web/. Maskiert ist nur, was nie gleich aussieht: der animierte
 * Sprite (Golden-Vergleich nur ohne Rauschen, EPIC-P6 Premortem 5) und die
 * laufende Restzeit — diese Flächen speichert das Golden schwarz, sonst würde
 * jeder Lauf ein anderes Bild schreiben. „Bewegung reduzieren" ist an, damit
 * Aura und Badge still stehen.
 *
 * Keine neue Abhängigkeit von VoidWarden (ADR-0003): Playwright und Chromium
 * kommen — wie bei scripts/readme-screenshots.mjs — aus dem AncientVoid-
 * Checkout (Default `../AncientVoid`, `--av-checkout=<pfad>` oder
 * `VOIDWARDEN_AV_CHECKOUT`). Fehlen sie, ist das ein sichtbarer SKIP, der nie
 * als Pass zählt (docs/testing.md §2 Regel 6). Der Web-Build landet in einem
 * Temporärverzeichnis — `web/dist` und der SW-Stempel bleiben unberührt.
 *
 *   npm run check:golden              prüfen (läuft im Gate)
 *   npm run check:golden -- --update  Goldens schreiben, die fehlen oder über
 *                                     der Grenze abweichen — im selben Commit wie
 *                                     die Layout-Änderung, mit Begründung
 */
// Die Messfunktion (measure) läuft in der Seite, nicht in Node — ihre Globals:
/* global document, getComputedStyle, innerWidth, innerHeight */
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { checkGeometry } from "./golden/rules.mjs";
import { pixelDiff, neutralize } from "./golden/pixel-diff.mjs";

const repoRoot = resolve(import.meta.dirname, "..");
const OUT_DIR = join(repoRoot, "docs/golden/web");
const args = process.argv.slice(2);
const UPDATE = args.includes("--update");
const avArg = args.find((a) => a.startsWith("--av-checkout="));
const avRoot = resolve(repoRoot, avArg?.slice("--av-checkout=".length) ?? process.env.VOIDWARDEN_AV_CHECKOUT ?? "../AncientVoid");
/** Anteil maskenfreier Pixel, ab dem ein Bild als abweichend gilt (Toleranz für Chromium-Versionen). */
const MAX_DIFF_RATIO = 0.005;

const PROFILES = [
  { id: "handy-hoch", width: 412, height: 915 },
  { id: "handy-quer", width: 915, height: 412 },
  { id: "tablet", width: 768, height: 1024 },
];

/**
 * Je Fall: Demo-Abfrage, was gelten muss, was zusätzlich maskiert bleibt. `after`
 * ist eine Geste/Taste vor der Messung (oder eine Folge davon); `settle` ist die
 * Wartezeit danach; `noImage` prüft nur (das Bild sähe aus wie ein anderes).
 */
const CASES = [
  { id: "idle", query: "demo=idle", expect: { takeOpen: false } },
  { id: "freigabe", query: "demo=approval", expect: { takeOpen: false } },
  { id: "freigabe-offen", query: "demo=approval&overlay=take", expect: { takeOpen: true }, mask: ["#take-meta"] },
  { id: "menu", query: "demo=idle&overlay=menu", expect: { takeOpen: false, menuOpen: true, activeId: "menu-status", shown: ["#menu-entries"], hidden: ["#menu-help"] } },
  { id: "tutorial", query: "demo=idle&overlay=tutorial", expect: { takeOpen: false, menuOpen: true, activeId: "menu-help-title", shown: ["#menu-help"], hidden: ["#menu-entries"] } },
  { id: "menu-esc", query: "demo=idle&overlay=menu", after: "escape", noImage: true, expect: { takeOpen: false, menuOpen: false, activeId: "menu-btn" } },
  // Fokus-Reihenfolge (T16.3): × → Status → Tutorial, am Ende beginnt es vorn
  { id: "menu-tab", query: "demo=idle&overlay=menu", after: "tab", noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "menu-tutorial" } },
  { id: "menu-tab-wrap", query: "demo=idle&overlay=menu", after: ["tab", "tab"], noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "menu-close" } },
  { id: "menu-shift-tab", query: "demo=idle&overlay=menu", after: ["shift-tab", "shift-tab"], noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "menu-tutorial" } },
  // Im Panel: × → Zurück
  { id: "tutorial-tab", query: "demo=idle&overlay=tutorial", after: "tab", noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "menu-close" } },
  { id: "tutorial-tab-wrap", query: "demo=idle&overlay=tutorial", after: ["tab", "tab"], noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "menu-back" } },
  { id: "menu-blocked", query: "demo=approval", after: "tap-menu", noImage: true, expect: { takeOpen: false, menuOpen: false, menuBtnDisabled: true } },
  // Player-Karte (EPIC-P17 T17.2) gegen Demo-Daten: spielt, veraltet, nichts aktiv
  { id: "player", query: "demo=idle&overlay=player", expect: { takeOpen: false, menuOpen: true, activeId: "player-title", shown: ["#menu-player"], hidden: ["#menu-entries", "#menu-help"] } },
  { id: "player-reopen", query: "demo=idle&overlay=player", after: ["escape", "tap-menu", "tap-media"], noImage: true, expect: { takeOpen: false, menuOpen: true, activeId: "player-title", shown: ["#menu-player"] } },
  { id: "player-stale", query: "demo=idle&overlay=player-stale", expect: { takeOpen: false, menuOpen: true, activeId: "player-title", shown: ["#menu-player"], hidden: ["#menu-entries", "#menu-help"] } },
  { id: "player-empty", query: "demo=idle&overlay=player-empty", expect: { takeOpen: false, menuOpen: true, activeId: "player-title", shown: ["#menu-player"], hidden: ["#menu-entries", "#menu-help"] } },
  { id: "status", query: "demo=idle&overlay=menu", after: "tap-status", settle: 2600, noImage: true, expect: { takeOpen: false, menuOpen: false, activeId: "menu-btn", bubbleIncludes: "Keine Session im Fokus." } },
];

const AFTER = {
  escape: (page) => page.keyboard.press("Escape"),
  tab: (page) => page.keyboard.press("Tab"),
  // force: die Taste trägt bei wartender Freigabe aria-disabled — ein echter Tipp trifft sie trotzdem
  "tap-menu": (page) => page.locator("#menu-btn").click({ force: true }),
  "tap-media": (page) => page.locator("#menu-media").click(),
  "tap-status": (page) => page.locator("#menu-status").click(),
  "shift-tab": (page) => page.keyboard.press("Shift+Tab"),
};

/** Selektoren, deren Fläche nie pixelgleich ist (Animation), in Geräte-Pixeln. */
const ANIMATED = ["#nyx-stage-canvas", "#nyx-header"];
/** Selektoren, deren Sichtbarkeit die Fälle über expect.shown/hidden verlangen. */
const WATCH = ["#menu-entries", "#menu-help", "#menu-player"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ttf": "font/ttf",
};

const failures = [];
const fail = (msg) => failures.push(msg);
const skip = (reason) => {
  console.log(`SKIP (golden): ${reason} — Golden-Bilder nicht geprüft (zählt nicht als Pass).`);
  process.exit(0);
};

function findPlaywright(root) {
  for (let d = root; ; d = dirname(d)) {
    const p = join(d, "node_modules/playwright/index.mjs");
    if (existsSync(p)) return p;
    if (dirname(d) === d) return null;
  }
}

const playwright = findPlaywright(avRoot);
if (playwright === null) {
  skip(`Playwright nicht gefunden (AncientVoid-Checkout ${avRoot} ohne node_modules/playwright)`);
}
const { chromium } = await import(pathToFileURL(playwright).href);

/** Misst die Seite; `mask` sind die fallbezogenen Selektoren, `#take-meta` u. ä. */
const measure = ({ animated, watch, mask }) => {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  // Sichtbar heißt gerendert: display und Layout zählen, nicht das hidden-Attribut
  // (display:flex einer stärkeren Regel überstimmt es sonst — solche Fälle gab es).
  const shown = (el) => el !== null && getComputedStyle(el).display !== "none" && el.getClientRects().length > 0;
  const footer = document.querySelector("#footer");
  const fr = footer === null ? null : footer.getBoundingClientRect();
  // Fehlt der Footer, misst rules.mjs das als Verstoß — hier nicht abstürzen.
  const hit = fr === null ? null : document.elementFromPoint(fr.x + fr.width / 2, fr.y + fr.height / 2);
  return {
    vw: innerWidth,
    vh: innerHeight,
    scrollW: document.documentElement.scrollWidth,
    stage: rect("#stage"),
    nyx: rect("#nyx-wrap"),
    line: rect("#stage-line"),
    sentence: rect("#stage-sentence"),
    attn: rect("#attn"),
    band: rect("#band"),
    footer: rect("#footer"),
    menuBtn: rect("#menu-btn"),
    take: rect("#take"),
    menu: rect("#menu"),
    takeOpen: shown(document.querySelector("#take")),
    menuOpen: shown(document.querySelector("#menu")),
    menuBtnDisabled: document.querySelector("#menu-btn")?.getAttribute("aria-disabled") === "true",
    activeId: document.activeElement === null ? null : document.activeElement.id,
    bubbleText: shown(document.querySelector("#bubble")) ? (document.querySelector("#bubble").textContent ?? "") : null,
    footerHitInTake: hit !== null && hit.closest("#take") !== null,
    buttons: [...document.querySelectorAll("#footer button, #menu button")]
      .filter((b) => shown(b))
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { id: b.id, w: r.width, h: r.height };
      }),
    masks: [...animated, ...mask].map(rect).filter((m) => m !== null && m.w > 0 && m.h > 0),
    shown: Object.fromEntries(watch.map((sel) => [sel, shown(document.querySelector(sel))])),
    hidden: Object.fromEntries(watch.map((sel) => [sel, !shown(document.querySelector(sel))])),
  };
};

const tmp = mkdtempSync(join(tmpdir(), "vw-golden-"));
let server = null;
let browser = null;
try {
  const build = spawnSync(
    process.execPath,
    [join(repoRoot, "node_modules/vite/bin/vite.js"), "build", "--outDir", join(tmp, "dist"), "--emptyOutDir"],
    { cwd: join(repoRoot, "web"), encoding: "utf8" },
  );
  if (build.status !== 0) {
    console.error(`FAIL: Web-Build fehlgeschlagen:\n${(build.stderr || build.stdout).slice(-1200)}`);
    process.exit(1);
  }
  const dist = join(tmp, "dist");
  server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    let file = normalize(join(dist, path));
    if (!file.startsWith(dist)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, "index.html");
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    browser = await chromium.launch();
  } catch (err) {
    skip(`Chromium startet nicht (${(err instanceof Error ? err.message : String(err)).split("\n")[0]}) — Playwright-Browser installieren?`);
  }

  if (UPDATE) mkdirSync(OUT_DIR, { recursive: true });
  let compared = 0;
  let same = 0;
  let written = 0;
  for (const profile of PROFILES) {
    const context = await browser.newContext({
      viewport: { width: profile.width, height: profile.height },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    for (const c of CASES) {
      const name = `${profile.id}--${c.id}.png`;
      await page.goto(`${origin}/?${c.query}`, { waitUntil: "load" });
      await page.locator("#nyx-stage-canvas").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400); // Satz-Typewriter und Layout beruhigen sich
      if (c.after !== undefined) {
        for (const step of Array.isArray(c.after) ? c.after : [c.after]) await AFTER[step](page);
        await page.waitForTimeout(c.settle ?? 150); // close-Ereignis, Fokuswechsel, Blasen-Typewriter
      }
      const geo = await page.evaluate(measure, { animated: ANIMATED, watch: WATCH, mask: c.mask ?? [] });
      for (const problem of checkGeometry(geo, c.expect)) fail(`${name}: ${problem}`);
      if (c.noImage === true) continue;
      const shot = PNG.sync.read(await page.screenshot({ type: "png" }));
      const file = join(OUT_DIR, name);
      const exists = existsSync(file);
      const diff = exists ? pixelDiff(shot, PNG.sync.read(readFileSync(file)), geo.masks) : null;
      const deviates = diff === null || diff.ratio > MAX_DIFF_RATIO;
      if (UPDATE) {
        // Nur schreiben, wenn das Bild fehlt oder wirklich abweicht — Rauschen unter
        // der Grenze (±1 in Flächen unter dem Backdrop) würde sonst bei jedem Lauf
        // ein neues Byte-Bild erzeugen. Maskierte Flächen schwarz speichern: der
        // animierte Sprite ist nie zweimal dasselbe Bild.
        if (deviates) {
          writeFileSync(file, PNG.sync.write(neutralize(shot, geo.masks)));
          written++;
        } else {
          same++;
        }
        continue;
      }
      compared++;
      if (!exists) {
        fail(`${name}: Golden-Bild fehlt — mit \`npm run check:golden -- --update\` anlegen`);
        continue;
      }
      if (deviates) {
        fail(`${name}: weicht vom Golden ab (${((diff?.ratio ?? 1) * 100).toFixed(2)} % der Pixel, Grenze ${(MAX_DIFF_RATIO * 100).toFixed(2)} %)`);
      } else {
        same++;
      }
    }
    await context.close();
  }
  const images = PROFILES.length * CASES.filter((c) => c.noImage !== true).length;
  const checks = PROFILES.length * CASES.length;
  if (UPDATE) {
    console.log(
      `check:golden — ${written} Golden-Bild(er) nach ${OUT_DIR} geschrieben, ${same} innerhalb der Grenze belassen ` +
        `(${checks} Messungen; jede Änderung im selben Commit begründen).`,
    );
  } else {
    for (const f of failures) console.error(`FAIL: ${f}`);
    console.log(
      `check:golden — ${images} Golden-Bilder (${PROFILES.length} Profile), ${checks} Messungen: ` +
        `${same} von ${compared} unverändert, ${failures.length} Verstöße`,
    );
  }
} finally {
  await browser?.close();
  if (server !== null) await new Promise((r) => server.close(r));
  rmSync(tmp, { recursive: true, force: true });
}

if (failures.length > 0) process.exit(1);
