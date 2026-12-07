/**
 * Menü des Web-Kiosks (EPIC-P16): reine Logik ohne DOM — der Zustand des
 * Blattes, seine Einträge und die Texte, die ein Tipp zeigt. Die Verdrahtung
 * (Dialog, Fokus) liegt in main.ts; die Messung am Layout fährt check:golden.
 */

/**
 * Hinweis für eine sichtbar inaktive Fläche (EPIC-P6 T6.8: „Flächen ohne
 * Folgefunktion sind sichtbar inaktiv, nie stumm wirkungslos"). Ein Tipp auf
 * eine inaktive Fläche sagt, woran es liegt — still wirkt bei uns nichts.
 */
export function inactiveHint(label: string): { title: string; body: string } {
  return { title: label, body: "Gibt es hier noch nicht." };
}
