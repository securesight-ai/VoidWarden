#!/usr/bin/env node
// EPIC-P116 T116.8 — eine Versionsquelle: alle Workspace-Versionen gleich dem Wurzel-package.json,
// Protokollversion in TypeScript (protocol/src/index.ts) gleich der Firmware-Konstante (constants.h).
// Die Firmware-Build-Version (VOIDWARDEN_FW_VERSION in platformio.ini) wird angezeigt, nicht erzwungen:
// sie zählt den Flash-Stand der Hardware und wechselt nur mit einem Flash (offene Entscheidung, siehe PR).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Reine Prüfung; liefert eine Liste von Problemen (leer = grün). */
export function checkVersions({ rootVersion, packages, protocolTs, constantsH }) {
  const problems = [];
  for (const [name, version] of Object.entries(packages)) if (version !== rootVersion) problems.push(`${name}: Version ${version} ≠ Wurzel ${rootVersion}`);
  const ts = /PROTOCOL_VERSION\s*=\s*(\d+)/.exec(protocolTs)?.[1];
  const fw = /kProtocolVersion\s*=\s*(\d+)/.exec(constantsH)?.[1];
  if (!ts) problems.push("protocol/src/index.ts: PROTOCOL_VERSION nicht gefunden");
  if (!fw) problems.push("firmware/src/protocol/constants.h: kProtocolVersion nicht gefunden");
  if (ts && fw && ts !== fw) problems.push(`Protokollversion: TypeScript ${ts} ≠ Firmware ${fw}`);
  return problems;
}

function main() {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const pkg = (p) => JSON.parse(read(p)).version;
  const root = pkg("package.json");
  const problems = checkVersions({
    rootVersion: root,
    packages: { companion: pkg("companion/package.json"), protocol: pkg("protocol/package.json"), web: pkg("web/package.json") },
    protocolTs: read("protocol/src/index.ts"),
    constantsH: read("firmware/src/protocol/constants.h"),
  });
  for (const p of problems) console.error(`FAIL: ${p}`);
  if (problems.length) process.exit(1);
  const fwBuild = /VOIDWARDEN_FW_VERSION=(0x[0-9a-fA-F]+)/.exec(read("firmware/platformio.ini"))?.[1] ?? "?";
  console.log(`check:versions — Produkt ${root}, Protokoll ${/PROTOCOL_VERSION\s*=\s*(\d+)/.exec(read("protocol/src/index.ts"))[1]}, Firmware-Build ${fwBuild} (nicht erzwungen)`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
