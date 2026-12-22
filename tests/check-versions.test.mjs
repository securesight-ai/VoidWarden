import assert from "node:assert/strict";
import { test } from "node:test";
import { checkVersions } from "../scripts/check-versions.mjs";

const ok = { rootVersion: "1.0.0", packages: { companion: "1.0.0", protocol: "1.0.0", web: "1.0.0" }, protocolTs: "export const PROTOCOL_VERSION = 1 as const;", constantsH: "constexpr uint8_t kProtocolVersion = 1;" };

test("T116.8: gleiche Versionen und Protokolle sind grün", () => {
  assert.deepEqual(checkVersions(ok), []);
});

test("T116.8: abweichende Workspace-Version und Protokollversion werden benannt", () => {
  const problems = checkVersions({ ...ok, packages: { ...ok.packages, web: "1.1.0" }, constantsH: "constexpr uint8_t kProtocolVersion = 2;" });
  assert.deepEqual(problems, ["web: Version 1.1.0 ≠ Wurzel 1.0.0", "Protokollversion: TypeScript 1 ≠ Firmware 2"]);
});

test("T116.8: fehlende Konstanten sind ein Fehler, kein stilles Grün", () => {
  assert.equal(checkVersions({ ...ok, protocolTs: "", constantsH: "" }).length, 2);
});

test("T116.8: der echte Baum besteht die Prüfung", async () => {
  const { execFileSync } = await import("node:child_process");
  const out = execFileSync("node", ["scripts/check-versions.mjs"], { encoding: "utf8" });
  const root = JSON.parse((await import("node:fs")).readFileSync("package.json", "utf8")).version; // folgt dem Release, keine feste Zahl
  assert.match(out, new RegExp(`check:versions — Produkt ${root.replaceAll(".", "\\.")}`));
});
