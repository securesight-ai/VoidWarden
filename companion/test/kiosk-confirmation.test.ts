import { test } from "node:test";
import assert from "node:assert/strict";
import { KioskConfirmation } from "../src/kiosk-confirmation.ts";

test("Bestätigung gilt einmalig nur für den gezeigten Plan innerhalb von zehn Sekunden", () => {
  const confirm = new KioskConfirmation();
  const run = async () => {};
  confirm.offer({ id: "plan-a", summary: "Session Test stoppen", run }, "de", 100);
  assert.equal(confirm.accept({ id: "plan-b", submit: true }, 200), null);
  assert.equal(confirm.accept({ id: "plan-a", submit: true }, 200), run);
  assert.equal(confirm.accept({ id: "plan-a", submit: true }, 201), null);
  confirm.offer({ id: "plan-b", summary: "Session Test stoppen", run }, "de", 300);
  assert.equal(confirm.accept({ id: "plan-b", submit: true }, 10_300), null);
});

test("Sprachbestätigung akzeptiert nur das Bestätigungswort der Plansprache", () => {
  const confirm = new KioskConfirmation();
  const run = async () => {};
  const plan = { id: "plan-a", summary: "Session Test stoppen", run };
  confirm.offer(plan, "de", 0);
  assert.equal(confirm.acceptWord(plan.id, "ja, aber warte", 100), null);
  assert.equal(confirm.acceptWord(plan.id, "Ja.", 200), null, "die vorangehende falsche Antwort verwarf den Plan");
  confirm.offer(plan, "de", 0);
  assert.equal(confirm.acceptWord(plan.id, "JA.", 100), run);
  confirm.offer(plan, "en", 0);
  assert.equal(confirm.acceptWord(plan.id, "ja", 100), null);
  confirm.offer(plan, "en", 0);
  assert.equal(confirm.acceptWord(plan.id, "Yes!", 100), run);
});
