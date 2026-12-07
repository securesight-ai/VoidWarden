# ADR-0014 — Sprachsteuerung am Kiosk

**Status:** vorgeschlagen · **Datum:** 2026-12-07 · **Betrifft:** EPIC-P16 T16.1, W9, W13

## Kontext

Der Web-Kiosk zeigt den Zustand von AncientVoid und nimmt Touch-Freigaben entgegen.
Für feste Sprachbefehle braucht er einen begrenzten Eingabepfad. Das Board und das
serielle Link-Protokoll bleiben unverändert.

## Entscheidungsvorschlag

- Der Menüpunkt „Sprachsteuerung“ öffnet Push-to-Talk. Aufnahme und Anzeige enden
  beim Loslassen, beim Verbergen der Seite oder nach spätestens 30 s. Während
  Nyx spricht, und solange eine Freigabe wartet, startet keine Aufnahme.
- Der Browser überträgt das Audio über den bestehenden WebSocket an den Companion.
  Dieser nutzt die lokale Hub-Erkennung (`POST /api/stt`, AncientVoid ADR-0028).
  Audio und Transkript gelangen weder in Ereignisse noch in Logs. Cloud-Sprachdienste
  und die Web Speech API sind ausgeschlossen.
- Der Hub plant deterministisch anhand fester deutscher und englischer Formulierungen
  und löst Ziele im Kontext `kiosk` auf. Die Sprachwahl folgt der Kopfzeile.
  Bei Mehrdeutigkeit zeigt der Kiosk die Auswahl. Agent-Text bleibt Anzeigedatum.
  Ein LLM ist für den Ablauf keine Voraussetzung.
- Die Allowlist umfasst Session starten, auf eine vorhandene Rückfrage mit einer
  vorgegebenen Option antworten, Session anhalten, beenden, archivieren und
  anheften. Lesend sind `sessions.summary` und `approvals.pending` vorgesehen.
  Der verbindliche Katalog mit Aktionsnamen und Formulierungen kommt aus dem
  Hub-Contract (AV-D4). Medienbefehle brauchen eine eigene Freigabe in der Policy
  (EPIC-P17, AV-D5).
- Schreibpläne brauchen die sichtbare Vorschau und innerhalb von 10 s eine bewusste
  Bestätigung per Tipp oder ein zum angezeigten Plan gebundenes „ja“/„yes“.
  Der Hub bindet das `confirmToken` an den Plan und prüft beim Ausführen die Policy
  erneut. Abbruch, Ablauf und Wechsel des Plans verwerfen die Bestätigung.
  Der Kiosk meldet Erfolg erst nach bestätigter Hub-Antwort.
- Der Companion nutzt für die Hub-Aufrufe den minimal berechtigten Akteur
  `companion:<name>` aus AV-D4. Der Kiosk erhält kein Hub-Token. Die Allowlist
  gestattet weder Chat noch freies Prompt-Diktat, Freigaben per Stimme,
  `destructive`/`reasonRequired` oder Befehle zur Bedienung von PC-Ansichten.
  Die Touch-Freigabe bleibt ein eigener Vorgang nach ADR-0001/0004/0012.

## Umsetzung und Abnahme

Nach Annahme können Aufnahme, Echo-Sperre und Vorschau gegen den Fake-Hub
beginnen. AV-D4 muss für die echten Plan- und Ausführungspfade, Lesebefehle und
DE/EN-Contract vorliegen. Die WebSocket-Nachrichten erhalten Schema und gültige
sowie ungültige Fixtures. Unit- und Integrationstests belegen Aufnahmegrenzen,
Freigabevorrang, Echo-Sperre, Planbindung und Ausfallpfade. Sprachprobe am Handy
und Hub-Messlauf bleiben eigene Abnahmepunkte. Der Ist-Stand in der Spec gilt
bis zur Umsetzung weiter.
