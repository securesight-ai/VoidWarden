/**
 * Menü des Web-Kiosks (EPIC-P16): reine Logik ohne DOM — Zustand des Blattes,
 * seine Einträge und die Texte, die ein Tipp zeigt. Die Verdrahtung (Dialog,
 * Fokus) liegt in main.ts; die Messung am Layout fährt check:golden.
 */

export type MenuPanel = "list" | "help" | "player" | "voice";

/** Überschrift des Blattes je Panel. */
export const MENU_PANEL_TITLES: Readonly<Record<MenuPanel, string>> = { list: "Menü", help: "Tutorial", player: "Medien", voice: "Sprachsteuerung" };

export interface MenuState {
  open: boolean;
  panel: MenuPanel;
}

export const MENU_CLOSED: MenuState = { open: false, panel: "list" };

/** Was der Zustand nicht selbst weiß: wartet eine Freigabe? */
export interface MenuEnv {
  approvalPending: boolean;
}

export type MenuEvent =
  /** Tipp auf die Menü-Taste. */
  | { type: "request_open" }
  /** Esc, ×, Backdrop. */
  | { type: "request_close" }
  /** renderTake(): eine Freigabe ist da (pending) oder weg. */
  | { type: "approval"; pending: boolean }
  /** Eintrag gewählt (Panel wechseln, „Zurück“ = list). */
  | { type: "show_panel"; panel: MenuPanel };

export type MenuEffect = "none" | "opened" | "closed" | "blocked_approval";

/**
 * Blatt-Zustand. Zwei Grenzen tragen die Epics vor: Eine wartende Freigabe hat
 * Vorrang vor dem Menü — das Blatt öffnet nicht, solange eine wartet, und
 * schließt, sobald eine ankommt (AC-P16-10, PM16-7). Und der Zustand weiß
 * nichts vom approval-Objekt: die Umgebung kommt als env herein.
 */
export function reduceMenu(state: MenuState, event: MenuEvent, env: MenuEnv): { state: MenuState; effect: MenuEffect } {
  switch (event.type) {
    case "request_open":
      if (state.open) return { state, effect: "none" };
      if (env.approvalPending) return { state: MENU_CLOSED, effect: "blocked_approval" };
      return { state: { open: true, panel: "list" }, effect: "opened" };
    case "request_close":
      return state.open ? { state: MENU_CLOSED, effect: "closed" } : { state, effect: "none" };
    case "approval":
      if (event.pending && state.open) return { state: { ...state, open: false }, effect: "closed" };
      return { state, effect: "none" };
    case "show_panel":
      return state.open ? { state: { open: true, panel: event.panel }, effect: "none" } : { state, effect: "none" };
  }
}

export interface MenuEntry {
  /** DOM-id des Eintrags. */
  id: string;
  label: string;
  /** Zeile unter dem Namen: wofür der Eintrag gut ist — oder warum er noch nichts tut. */
  note: string;
  /** false = sichtbar inaktiv: ein Tipp zeigt den Hinweis und löst nichts aus. */
  available: boolean;
  icon: string;
}

export const INACTIVE_NOTE = "noch nicht verfügbar";

/** Reihenfolge im Blatt; die Sprachsteuerung steht ganz vorne (EPIC-P16 §1). */
export const MENU_ENTRIES: readonly MenuEntry[] = [
  { id: "menu-voice", label: "Sprachsteuerung", note: INACTIVE_NOTE, available: false, icon: "\u{1F3A4}" },
  { id: "menu-media", label: "Medien", note: INACTIVE_NOTE, available: false, icon: "\u{266B}" },
  { id: "menu-status", label: "Status", note: "Zuletzt aktive Session", available: true, icon: "\u{25CF}" },
  { id: "menu-tutorial", label: "Tutorial", note: "So bedienst du Nyx", available: true, icon: "?" },
];

/** Was ein Tipp auf einen Eintrag auslöst. */
export type MenuEntryAction = { type: "panel"; panel: MenuPanel } | { type: "status" };

const ENTRY_ACTIONS: Readonly<Record<string, MenuEntryAction>> = {
  "menu-status": { type: "status" },
  "menu-tutorial": { type: "panel", panel: "help" },
};

/** Was ein Tipp auf den Eintrag auslöst — oder null (keine Folgefunktion). */
export function menuEntryAction(id: string, playerDemo = false, voiceAvailable = false): MenuEntryAction | null {
  if (id === "menu-voice" && voiceAvailable) return { type: "panel", panel: "voice" };
  if (id === "menu-media" && playerDemo) return { type: "panel", panel: "player" };
  const entry = MENU_ENTRIES.find((e) => e.id === id);
  if (entry === undefined || !entry.available) return null;
  return ENTRY_ACTIONS[entry.id] ?? null;
}

/** Hinweis für die Menü-Taste, solange eine Freigabe wartet (Vorrang, AC-P16-10). */
export const MENU_BLOCKED_APPROVAL = { title: "Menü", body: "Erst die Freigabe neben Nyx." };

/**
 * Hinweis für eine sichtbar inaktive Fläche (EPIC-P6 T6.8: „Flächen ohne
 * Folgefunktion sind sichtbar inaktiv, nie stumm wirkungslos"). Ein Tipp auf
 * eine inaktive Fläche sagt, woran es liegt — still wirkt bei uns nichts.
 */
export function inactiveHint(label: string): { title: string; body: string } {
  return { title: label, body: "Gibt es hier noch nicht." };
}
