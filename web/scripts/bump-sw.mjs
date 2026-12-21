// BUG-0013: Bei jedem Build die SW-Cache-Version neu stempeln. Ein
// byte-verändertes sw.js ist das einzige Signal, das installierte Clients
// sicher zur Aktualisierung bringt — ein vergessener manueller Bump friert
// sonst eingefrorene Kiosk-Instanzen auf altem Stand ein.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

/** Ersetzt die CACHE-Zeile in einem sw.js-Inhalt durch einen UTC-Stempel. */
export function bump(content, stamp) {
  const re = /const CACHE = "nyx-shell-v[^"]*";.*$/m;
  if (!re.test(content)) throw new Error("CACHE-Zeile nicht gefunden");
  return content.replace(re, `const CACHE = "nyx-shell-v${stamp}"; // build-stamp (BUG-0013): Deployments erreichen Clients beim naechsten Start`);
}

/** EPIC-P116 T116.8: reproduzierbarer Stempel (yyyymmddhhmmss, UTC). Reihenfolge: SOURCE_DATE_EPOCH → Commit-Datum
 * (sauberer Baum) → Wanduhr (schmutziger Baum oder kein Git: ehrlich „jetzt“). Zwei Bauten desselben Commits
 * ergeben so dieselbe sw.js. */
export function stampFor({ sourceDateEpoch, commitDate, dirty, now }) {
  const fmt = (d) => d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const epoch = Number(sourceDateEpoch);
  if (sourceDateEpoch !== undefined && sourceDateEpoch !== "" && Number.isInteger(epoch) && epoch >= 0) return fmt(new Date(epoch * 1000));
  if (dirty === false && commitDate) {
    const t = new Date(commitDate);
    if (!Number.isNaN(t.getTime())) return fmt(t);
  }
  return fmt(now);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

if (process.argv[1]?.endsWith("bump-sw.mjs")) {
  const file = new URL("../public/sw.js", import.meta.url).pathname;
  let commitDate = null;
  let dirty = null;
  try {
    commitDate = git("show", "-s", "--format=%cI", "HEAD") || null;
    // sw.js selbst ändert der Bump — er darf den Baum nicht „schmutzig“ machen.
    dirty = git("status", "--porcelain", "--", ".", ":(exclude)web/public/sw.js") !== "";
  } catch {
    /* kein Git (Quellarchiv): ehrlich Wanduhr */
  }
  const stamp = stampFor({ sourceDateEpoch: process.env.SOURCE_DATE_EPOCH, commitDate, dirty, now: new Date() });
  writeFileSync(file, bump(readFileSync(file, "utf8"), stamp));
}
