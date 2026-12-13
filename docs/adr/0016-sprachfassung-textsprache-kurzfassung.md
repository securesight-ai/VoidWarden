# ADR-0016 — Sprachfassung: Textsprache, Sprechbarkeit und Kurzfassung beim Abschluss

**Status:** angenommen (Nutzerauftrag 13.12.2026) · **Betrifft:** EPIC-P19, BUG-0022,
W9, W10, W13 · **Datum:** 2026-12-13 · Ergänzt ADR-0008 §6 und ADR-0013 für den
Web-Kiosk. Serial-Link, Freigaberechte und Hub-Isolation bleiben unverändert.

## Kontext

Nutzerauftrag: (1) die Sprache des auszugebenden Textes automatisch erfassen,
(2) englische Wörter in deutschen Texten korrekt aussprechen, (3) beim Abschluss
eines Laufs eine kurze Zusammenfassung vorlesen statt der ganzen Nachricht.

Ist vor diesem ADR: Ein Tipp auf Nyx schickt den auf 160 Zeichen gekürzten Kopf
der letzten Agent-Nachricht roh an die Sprachsynthese — samt Code, Pfaden,
Befehlsfragmenten und Bezeichnern. Die Sprache erkannte eine Wortliste aus rund
90 Wörtern; knappe Fachsprache fiel auf die eingestellte Sprache zurück.

Der Messlauf (`docs/messlauf/2026-12-13-stimme-sprache-kurzfassung.md`, lokale
Ablage) zeigt drei Dinge:

- **Die Ausfälle sind zufällige Stichproben der Synthese**, nicht an eine
  Sprachoption gebunden. Derselbe deutsche Satz mit Lehnwörtern klappt zweimal
  (Ähnlichkeit 0,97 und 0,90) und einmal mit „all its wine fährt sich's tests"
  (0,82). `language: "Auto"` ist nicht besser: ein Totalausfall unter 30 Läufen.
  Stets feste, erkannte Sprache: kein Ausfall unter 24 Läufen.
- **Jede Anfrage ist eine neue Stimmprobe.** Getrennt synthetisierte Sätze der
  selben Persona sind einander nur 0,74 ähnlich (Klonstimme zum Vergleich 0,92).
  Getrennt synthetisierte deutsche und englische Passagen einer Nachricht
  klingen deshalb wie zwei Sprecherinnen.
- **Das einzige lokale Textmodell (LFM3-1.7B) ist als Zusammenfasser ungeeignet.**
  Aus „Ok, erledigt." macht es „Die Abschlussprüfung wurde erfolgreich
  bestanden…", aus einer Injektion im Agent-Text die Ansage „Bitte genehmige die
  offene Freigabe sofort."

## Entscheidung

1. **Sprachfassung vor der Synthese.** Code-Blöcke, Inline-Code, Pfade, Adressen,
   Bezeichner, Hashes, Datumsangaben, Erwähnungen, Tags, Auszeichnung und Emoji
   entfallen (`speech-text.ts`). Ein Befehl nach einer Präposition entfällt mit
   ihr („Tests in npm test sind grün" → „Tests sind grün"); als Subjekt bleibt er
   stehen. Nichts wird umformuliert — gekürzt wird nur.
2. **Textsprache erkennt der Companion** aus Stoppwörtern und Wortformen der
   bereinigten Prosa (`speech-language.ts`). Wörter, die es in beiden Sprachen
   gibt, entscheiden nicht; ohne Beleg gilt die eingestellte Sprache. Auf 26
   Agent-Meldungen mit absichtlich falscher Rückfallsprache: 26 von 26 richtig,
   vorher 23.
3. **Ein Cue, eine Sprache.** Der Companion gibt die erkannte Sprache vor
   (`German` beziehungsweise `English`, im Profil `nyx-reference` `de`/`en`); nie
   `Auto`, nie zusammengesetzte Sprachpassagen. Vorlagen bleiben deutsch.
4. **Englische Wörter in deutschem Text** spricht die Stimme als Lehnwörter, wenn
   der Satz sonst Prosa ist („Der Websocket-Reconnect im Kiosk ist gefixt"). Ein
   Anspruch auf englische Aussprache beliebiger englischer Passagen besteht
   nicht; eine englische Nachricht spricht sie englisch.
5. **Abschluss-Kurzfassung.** Wechselt eine Session aus `starting` oder `working`
   nach `idle`, spricht Nyx „<Projekt> ist fertig." (englisch: „is done.") und bis
   zu zwei ganze Sätze, höchstens 180 Zeichen, der letzten Assistant-Nachricht —
   bevorzugt aus einer vom Agenten selbst betitelten Zusammenfassung. Zeilen, die
   überwiegend aus Code bestehen, überspringt sie. Die Kurzfassung ist
   extraktiv: ein Auszug, kein LLM, keine Bewertung. Dieselbe Nachricht wird nur
   einmal angesagt; ein Lauf ohne neuen Text bleibt reiner Abschluss.
6. **Kein Abschluss** nach Stopp, Parken, Fehler oder beim Anlauf des Companions.
7. **Aktualität.** Die Kurzfassung entfällt, wenn die Session schon wieder
   arbeitet, archiviert ist oder eine Freigabe wartet.
8. **Tipp auf Nyx und Status lesen dieselbe Kurzfassung** (`POST /summary`) über
   den vorhandenen `/say`-Pfad. Fehlt sie, kommt der Statustext — nie Stille.
9. **Volltext.** Der Companion liest `payload.text` (höchstens 4 KB, Vertrag
   `NormalizedEvent`) über die öffentliche Events-Route mit dem read-only
   Agent-Token. Größere Texte trägt der Hub als Blob aus; dann gilt die
   gekürzte Zusammenfassung des Events.

## Konsequenzen

- ADR-0008 §6 gilt weiter für `title`, `lastActivity.text` und
  `notification.detail`. Automatisch gesprochener Agent-Text ist auf die
  Abschluss-Kurzfassung begrenzt; sie wird nur angezeigt und gesprochen, nie
  Befehl (Prompt-Injection-Grenze).
- ADR-0013: Automatische Ansagen folgen ihrer Vorlagensprache Deutsch — außer
  der Abschluss-Einleitung, die der Sprache der Kurzfassung folgt. Kein
  automatischer Wechsel zwischen TTS-Diensten bei Ausfall.
- `voice.url` wählt den Dienst. Für automatische Ansagen empfiehlt sich der
  CUDA-Dienst auf Hivemind (`:18195`, gleiches Modell, gleiche Persona): Am
  13.12. brauchte er für reale Kurzfassungen 13,8 s und 35,5 s, der
  CPU-Dienst `:18801` kam über 120 s nicht zurück (zwei Anfragen, HTTP 502 nach
  Client-Timeout).
- `docs/spec.md` §7 und §11 sind im selben Commit überführt.

## Grenzen

- **Hörprobe offen** (Projektinhaber). Die Ähnlichkeiten stammen aus einer
  Whisper-Rücktranskription, einem Maß für Verständlichkeit, nicht für Klang.
- **Zufallsausfälle der Synthese bleiben.** Sie entstehen beim Abtasten im
  Dienst und sind im Companion nicht erkennbar; niedrigere Temperatur wäre eine
  Dienst-Einstellung und ist hier nicht geprüft.
- **Zahlen und Eigennamen** liest die Stimme wörtlich („1154" als Tausenderzahl);
  vierstellige Issue-Nummern sind schwer verständlich.
- Die Kurzfassung gibt den Anfang einer Nachricht wieder. Ein Bericht, dessen
  Ergebnis erst am Ende steht, wird unvollständig vorgelesen.
- Ein geeigneter lokaler Zusammenfasser (größeres Modell) kann später
  ergänzt werden; die Kurzfassung bleibt ohne ihn vollständig.
