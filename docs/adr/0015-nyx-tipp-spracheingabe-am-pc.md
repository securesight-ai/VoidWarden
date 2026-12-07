# ADR-0015 — Tapp auf Nyx startet die Spracheingabe am PC

**Status:** akzeptiert (2026-12-07) · **Datum:** 2026-12-07 · **Betrifft:** EPIC-P18 T18.1, W9

## Kontext

Der Web-Kiosk soll das Diktat in der AncientVoid-PWA am PC per Tipp auslösen.
T18.5 macht den Status der zuletzt aktiven Session über „Menü → Status“
erreichbar. Der ESP32 hat einen eigenen Status-Tipp.

## Entscheidung

- Der erste Tipp auf Nyx im Web-Kiosk fordert über Companion und Hub die Aufnahme
  in der PC-PWA an. Der zweite Tipp fordert das Ende an. Der Hub wählt die zuletzt
  aktive geeignete PC-PWA nach AV-D6. Aufnahme, Text und Einfügen erfolgen dort.
- Der Companion leitet bestätigte Zustände der PC-PWA weiter. „Hört am PC“ erscheint
  nach bestätigtem Aufnahmestart als Aura, Zustandszeile und Blase. Ergebnis oder
  Fehler beenden die Anzeige. Nach 15 s ohne Rückmeldung endet sie mit „keine
  Antwort vom PC“. Der Timeout bestätigt weder Aufnahmeende noch Einfügen.
- Der Kiosk zeigt getrennte Gründe für einen nicht erreichbaren PC, fehlendes
  Mikrofonrecht und eine PWA im Hintergrund. Nach Abschluss unterscheidet er
  „eingefügt in …“ von „nur in der Zwischenablage“. Der Companion protokolliert
  Zustände und Fehlergründe ohne diktierten Text.
- Eine wartende Freigabe hat Vorrang. Ein Tipp auf Nyx startet in dieser Lage keine
  Aufnahme und entscheidet keine Freigabe. Der bisherige Status bleibt über das
  Menü verfügbar und der ESP32 behält seinen Status-Tipp.
- Das Mikrofon am Handy gehört zu EPIC-P16. Auswahl zwischen PCs und
  Versand des diktierten Texts am Kiosk liegen außerhalb dieser Entscheidung.

## Zielgerät und Eingabefeld

Bei mehreren PCs wählt AV-D6 die zuletzt aktive geeignete PC-PWA. Nur das
fokussierte geeignete Eingabefeld dieser PWA kommt für das Einfügen infrage.
Fehlt beim Einfügen ein geeignetes fokussiertes Feld, landet der Text in der
Zwischenablage dieses PCs. Die PWA meldet den tatsächlichen Ausgang zurück.

## Umsetzung und Abnahme

Mit AV-D6 werden Anfordern, Stoppen und Zustandsrückmeldung
über den Hub-Contract umgesetzt. WebSocket-Schema und Fixtures belegen beide
Richtungen. Unit- und Integrationstests prüfen Timeout, Freigabevorrang,
Status im Menü und Fehlerrückmeldungen. Der Projektinhaber nimmt Handy, PC-PWA
und echtes Mikrofon zusammen ab.
