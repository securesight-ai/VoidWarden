/**
 * Kurzfassung (EPIC-P19): Der Companion liefert die Kurzfassung der letzten
 * Agent-Nachricht (POST /summary); gelesen wird sie statt der ganzen Nachricht.
 * Fehlt sie, kommt der Statustext — nie Stille.
 */
export interface SessionSummary {
  session_id: string;
  text: string;
  lang: "de" | "en";
}

export interface Speech {
  /** Was Nyx sagt: Name oder Status, dann die Kurzfassung. */
  text: string;
  /** Was die Blase während des Vorlesens zeigt. */
  bubble: string;
  lang: "de" | "en";
}

/** Antwort von POST /summary; alles andere ist keine Kurzfassung. */
export function parseSummary(value: unknown): SessionSummary | null {
  if (value === null || typeof value !== "object") return null;
  const { session_id, text, lang } = value as Record<string, unknown>;
  if (typeof session_id !== "string" || typeof text !== "string" || (lang !== "de" && lang !== "en")) return null;
  return { session_id, text, lang };
}

export function speechFrom(title: string, short: SessionSummary | null, fallbackBody: string, fallbackLang: "de" | "en"): Speech {
  if (short === null || short.text === "") return { text: `${title}. ${fallbackBody}`, bubble: fallbackBody, lang: fallbackLang };
  return { text: `${title}. ${short.text}`, bubble: short.text, lang: short.lang };
}
