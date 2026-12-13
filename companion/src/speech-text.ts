/**
 * Sprachfassung (EPIC-P19 T19.1, BUG-0022): macht Agent-Text sprechbar. Reine Funktionen.
 *
 * Messlauf 2026-12-13: Die Stimme gerät bei Code, Pfaden, Befehlsfragmenten und
 * Bezeichnern ins Stolpern. Diese Teile verschwinden daher vor der Synthese; übrig
 * bleibt Prosa, aus der die Kurzfassung ganze Sätze übernimmt. Nichts wird
 * umformuliert oder ergänzt — gekürzt wird nur (ADR-0008: nichts wird erfunden).
 */

const FENCED = /```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/g;
/** Backticks werden abgezogen; über den Inhalt entscheiden die Wort- und Befehlsregeln (`npm test`, `a/b.ts`). */
const INLINE_CODE = /`+([^`\n]*)`+/g;
const THINK_BLOCK = /<think\b[^>]*>[\s\S]*?(?:<\/think\s*>|$)/gi;
const TAG = /<\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?>/g;
/** Angefangener Tag am Textende — die Hub-Zusammenfassung ist auf 200 Zeichen gekürzt. */
const UNFINISHED_TAG = /<\/?[A-Za-z][\w-]*\s*$/;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const LINK = /\[([^\]]+)\]\([^)]*\)/g;
const REFERENCE_LINK = /\[([^\]]+)\]\[[^\]]*\]/g;
const HEADING = /^[ \t]*#{1,6}[ \t]+\S.*$/gm;
const RULE = /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm;
const QUOTE = /^[ \t]*>[ \t]?/gm;
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+/gm;
const CHECKBOX = /\[[ xX]\][ \t]*/g;
const TABLE_SEPARATOR = /^[ \t]*\|?[ \t:|-]+(?:\|[\s:|-]*)*\|?[ \t]*$/gm;

/**
 * Ein Befehl nach einer Präposition („Tests in npm test", „per git push") stört die
 * Stimme und entfällt mitsamt der Präposition. Als Subjekt bleibt er stehen („npm
 * test ist grün"). Nur eindeutige Werkzeuge: `node`, `make` und `go` sind zugleich
 * gewöhnliche Wörter.
 */
const TOOL = "npm|pnpm|yarn|npx|bun|pip3?|cargo|pytest|jest|vitest|playwright|tsc|eslint|prettier|docker|podman|kubectl|glab|curl|wget|ssh|scp|pio|ffmpeg|hubctl|av-zugang";
const FLAGS = "(?:-{1,2}[\\w-]+ )*";
const ARG = "[\\w@:./+-]+";
const CALL = `(?:(?:${TOOL}) ${FLAGS}(?:run )?${FLAGS}${ARG})`;
const GIT = "(?:git (?:push|pull|fetch|commit|checkout|merge|rebase|revert|reset|status|log|diff|clone|stash|branch|tag|apply|cherry-pick|init|add|rm|mv|show|blame|worktree|am))";
const COMMAND_PREPOSITION = "mit|in|per|via|durch|ohne|bei|über|on|with|using|through|by";
const COMMAND = new RegExp(
  `\\b(?:${COMMAND_PREPOSITION}) (?:sudo )?\\b(?:(?:gh|systemctl) (?:--user )?[\\w-]+ [\\w.@/-]+|${CALL}|${GIT})` +
    `(?: (?:und|and|or|oder) (?:${CALL}|${GIT}))*`,
  "gi",
);

/** Namen mit Endung (`tsconfig.base.json`, `main.ts`, `a.ts`); `z. B.` bleibt Wort. */
const DOTTED_NAME = /\p{L}{2,}\.\p{L}{2,}(?:\.\p{L}{2,})*|\p{L}+\.(?:ts|js|jsx|tsx|mjs|cjs|py|rb|go|rs|java|kt|cpp|hpp|cs|sh|bash|zsh|json|ya?ml|toml|ini|cfg|conf|env|txt|md|xml|html|css|scss|sql|lock|log|csv|map|png|jpe?g|gif|svg|webp|wav|mp3|ogg|flac|ttf|pdf|zip|gz|tar|xz|bin|exe|so|service|rules)$/iu;
const HEX_HASH = /^(?=[0-9a-f]*\d)[0-9a-f]{7,40}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}(?:-\d{2})?(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const DIGIT_IN_WORD = /\p{L}\d|\d\p{L}/u;
const UNDERSCORE_IN_WORD = /_\p{L}|\p{L}_|\d_/u;
const SYMBOL = /[={}|\\$]|\p{L}\(/u;
/** Ziffern im Wort sind ein Bezeichner (`v6`, `utf8`) — außer geläufigen Kurzwörtern. */
const COMMON_ALNUM_WORD = /^(?:3D|4K|8K|5G|B2B|P2P|Web3|i18n|l10n)$/;

function isFileLike(segment: string): boolean {
  const lowerHyphenIdentifier = /^[a-zäöü]+(?:-[a-zäöü]+)+$/.test(segment) && segment.length >= 10;
  return /_/.test(segment) || DIGIT_IN_WORD.test(segment) || DOTTED_NAME.test(segment) || /[a-zäöü][A-ZÄÖÜ]/.test(segment) || lowerHyphenIdentifier;
}

function slashTokenIsPath(core: string): boolean {
  const segments = core.split(/[\\/]/).filter((s) => s !== "");
  return segments.length >= 3 || segments.some(isFileLike);
}

/** true, wenn das Wort als Ganzes kein gesprochenes Wort ist: Pfad, Adresse, Bezeichner, Hash, Datum. */
function isCodeWord(word: string): boolean {
  if (word === "" || COMMON_ALNUM_WORD.test(word)) return false;
  if (strongCode(word)) return true;
  // Bindestrich-Wörter (`3D-Nyx`, `v6-Release`) sind nur dann Code, wenn ein Teil einer ist.
  if (word.includes("-")) return word.split("-").some((part) => isCodeWord(part));
  return isCodeSegment(word);
}

function strongCode(word: string): boolean {
  if (word.includes("/")) return slashTokenIsPath(word);
  return (
    /^@\p{L}/u.test(word) ||
    /^#\p{L}/u.test(word) ||
    /^[a-z][\w+.-]*:(?:\/\/|$)|^www\./i.test(word) ||
    word.includes("@") ||
    DOTTED_NAME.test(word) ||
    UUID.test(word) ||
    ISO_DATE.test(word) ||
    UNDERSCORE_IN_WORD.test(word) ||
    SYMBOL.test(word)
  );
}

function isCodeSegment(segment: string): boolean {
  return HEX_HASH.test(segment) || DIGIT_IN_WORD.test(segment) || /^\d{7,}$/.test(segment);
}

const LEADING_PUNCTUATION = /^[^\p{L}\p{N}@#~./]+/u;
const TRAILING_PUNCTUATION = /[^\p{L}\p{N}%)]+$/u;
/** Präposition, deren Bezug entfällt, wenn das folgende Wort Code ist. */
const PREPOSITION = /^(?:in|an|auf|unter|über|von|vom|zum|zur|bei|mit|nach|aus|für|durch|ohne|seit|um|to|from|with|into|on|at)$/u;

function coreOf(token: string): string {
  return token.replace(LEADING_PUNCTUATION, "").replace(TRAILING_PUNCTUATION, "");
}

/** Ein Bindestrich-Wort (`3D-Nyx`, `v6-Release`): die Code-Teile entfallen, die Wörter bleiben. */
function speechToken(token: string): string {
  const lead = token.match(LEADING_PUNCTUATION)?.[0] ?? "";
  const core = coreOf(token);
  // Satzzeichen bleibt; sonstige Zeichen ohne Wort (`=`, `->`, `)`, `**`) sind Trümmer.
  if (core === "") return /^[.,;:!?…—–]+$/.test(token) ? token : "";
  if (/^-{1,2}\p{L}/u.test(token)) return "";
  if (!isCodeWord(core)) return token;
  const kept = strongCode(core) ? "" : core.split("-").filter((part) => !isCodeWord(part)).join("-");
  // Das Satzende bleibt: es beendet den Satz auch ohne das Code-Wort.
  const end = token.match(/[.!?…]+$/u)?.[0] ?? "";
  return kept === "" ? end : `${lead}${kept}${end}`;
}

function speechLine(line: string): string {
  const out: string[] = [];
  for (const raw of line.split(/[ \t]/)) {
    const token = speechToken(raw);
    const dropped = token === "" || (coreOf(token) === "" && coreOf(raw) !== "");
    const previous = out.at(-1);
    if (dropped && previous !== undefined && out.length > 1 && PREPOSITION.test(coreOf(previous))) out.pop();
    out.push(token);
  }
  return out.join(" ");
}

/** Entfernt alles, was keine gesprochene Sprache ist. Behält Zeilen und Großschreibung. */
export function stripNonSpeech(raw: string): string {
  let text = raw.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  text = text.replace(FENCED, " ").replace(INLINE_CODE, " $1 ");
  text = text.replace(THINK_BLOCK, " ").replace(TAG, " ").replace(UNFINISHED_TAG, " ");
  text = text.replace(IMAGE, " ").replace(LINK, " $1 ").replace(REFERENCE_LINK, " $1 ");
  text = text.replace(HEADING, "").replace(RULE, "").replace(QUOTE, "").replace(LIST_ITEM, "").replace(CHECKBOX, "").replace(TABLE_SEPARATOR, "");
  text = text.replace(COMMAND, " ");
  return text
    .split("\n")
    .map(speechLine)
    .join("\n");
}

const EMPHASIS = /(\*\*|__|~~)(?=\S)|(?<=\S)(\*\*|__|~~)|(^|[\s(])[_*](?![*_])(?=\S)|(?<=\S)[_*](?![*_])(?=$|[\s.,;:!?)])/gm;
const EMOJI = /\p{Extended_Pictographic}|\uFE0F|\u200D|\u20E3/gu;
const ESCAPED = /\\([\\`*_{}[\]()#+.!~|-])/g;

/** Sprachfassung als eine Zeile: Prosa ohne Code und Auszeichnung, aufgeräumt. */
export function toProse(raw: string): string {
  const text = stripNonSpeech(raw)
    .replace(EMOJI, "")
    .replace(ESCAPED, "$1")
    .replace(EMPHASIS, (m) => m.replace(/\*\*|__|~~|[*_]/, ""));
  return tidy(text);
}

/** Klammern, deren Partner mit einem Code-Wort entfiel, werden ausgeglichen. */
function balanceParentheses(text: string): string {
  let out = text;
  while ((out.match(/\)/g) ?? []).length > (out.match(/\(/g) ?? []).length) out = out.replace(/\)(?=[^)]*$)/, "");
  while ((out.match(/\(/g) ?? []).length > (out.match(/\)/g) ?? []).length) out = out.replace(/\(/, "");
  return out;
}

function tidy(text: string): string {
  return balanceParentheses(
    text
      .replace(/\s*\|\s*/g, " ")
      .replace(/\s+/g, " ")
      .replace(/[^\S\n]+([,.;:!?…)\]])/g, "$1")
      .replace(/([([]) /g, "$1")
      .replace(/\(\s*\)|\[\s*\]/g, " ")
      .replace(/,\s*\)/g, ")")
      .replace(/[.!?…]+([,;:]+)/g, "$1")
      .replace(/,\s*\.|;\s*\.|:\s*[.;,]/g, ".")
      .replace(/([.!?…])\1+/g, "$1"),
  )
    .replace(/^[\s,;:.—–-]+/, "")
    .replace(/[\s,;:]+$/, "")
    .trim();
}

/** Abkürzungen mit Punkt beenden keinen Satz; die Punkte werden für das Zerlegen geschützt. */
const ABBREVIATION = /\b(?:[zZ]\.\s?B|bzw|ca|evtl|ggf|bspw|vgl|inkl|max|min|Nr|Str|Dr|Hr|Fr|etc|vs|cf|e\.\s?g|i\.\s?e|d\.\s?h|u\.\s?a|s\.\s?a|Abb|Abs|Art|approx|No|Fig|Std|u\.a|i\.d\.R)\./g;
const SENTENCE_END = /(?<=[.!?…]["'”’)\]]*)[ \t]+(?=[„"'“”‘'([]*[A-ZÄÖÜ0-9]|$)/g;

export function splitSentences(prose: string): string[] {
  if (prose.trim() === "") return [];
  const guarded = prose.replace(ABBREVIATION, (m) => m.replace(/\./g, "§"));
  return guarded
    .split(SENTENCE_END)
    .map((part) => part.replace(/§/g, ".").trim())
    .filter((part) => part !== "");
}

function cut(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const head = text.slice(0, Math.max(0, maxChars - 1));
  const at = head.lastIndexOf(" ");
  return `${(at > 0 ? head.slice(0, at) : head).trimEnd()}…`;
}

/** Ganze Sätze vom Anfang, höchstens `maxChars` Zeichen; ein zu langer erster Satz endet am Wort. */
export function leadSentences(prose: string, maxChars: number, maxSentences = Number.POSITIVE_INFINITY): string {
  const picked: string[] = [];
  let length = 0;
  for (const sentence of splitSentences(prose)) {
    if (picked.length >= maxSentences) break;
    if (picked.length === 0 && sentence.length > maxChars) return cut(sentence, maxChars);
    const next = length + (picked.length > 0 ? 1 : 0) + sentence.length;
    if (next > maxChars) break;
    picked.push(sentence);
    length = next;
  }
  return picked.join(" ");
}

/** Code- und Denk-Blöcke stehen über mehrere Zeilen: ihr Inhalt wird zeilenweise leer. */
function blankBlocks(raw: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, "");
  return raw.replace(/\r\n?/g, "\n").replace(FENCED, blank).replace(THINK_BLOCK, blank);
}

/**
 * Absätze: Eine Zeile ohne Satzende am Ende, auf die ein Kleinbuchstabe folgt,
 * ist ein Zeilenumbruch innerhalb eines Satzes und gehört zum vorigen Absatz.
 */
function paragraphs(raw: string): string[] {
  const out: string[] = [];
  for (const line of blankBlocks(raw).split("\n")) {
    const previous = out.at(-1);
    const continues = previous !== undefined && !/[.!?…:]\s*$/u.test(previous) && /^[a-zäöüß]/u.test(line.trimStart());
    if (continues) out[out.length - 1] = `${previous ?? ""}\n${line}`;
    else out.push(line);
  }
  return out;
}

const SUMMARY_WORDS = "(?:zusammenfassung|summary|tldr|tl;?dr|ergebnis|result(?:s)?|fazit|kurzfassung|überblick|overview)";
/** Überschrift (`## Summary`) oder fettgedrucktes bzw. bloßes Label mit Doppelpunkt (`**Ergebnis:**`, `Fazit:`). */
const LABEL = new RegExp(`^[ \\t]*(?:(?:#{1,6}[ \\t]+|\\*\\*[ \\t]*)${SUMMARY_WORDS}\\s*(?:\\*\\*)?\\s*(?::|$)|${SUMMARY_WORDS}\\s*:)`, "i");
const ANY_LABEL = /^[ \t]*(?:#{1,6}[ \t]+|\*\*[ \t]*)\p{L}[\p{L} -]*\s*(?:\*\*)?\s*:/u;
const HEADING_LINE = /^[ \t]*#{1,6}[ \t]+\S/;

/** Nutzt den Abschnitt, den der Agent selbst als Zusammenfassung betitelt hat. */
function summarySection(raw: string): string | null {
  const lines = blankBlocks(raw).split("\n");
  const start = lines.findIndex((line) => LABEL.test(line));
  if (start < 0) return null;
  const rest: string[] = [];
  for (const line of lines.slice(start)) {
    if (rest.length > 0 && (HEADING_LINE.test(line) || ANY_LABEL.test(line))) break;
    rest.push(line);
  }
  // Das Label endet vor seinem schließenden `**`; das bliebe sonst als verwaistes Zeichen.
  const section = rest.join("\n").replace(LABEL, "").replace(/^\*\*/, "");
  return toProse(section).length >= 8 ? section : null;
}

interface Candidate {
  prose: string;
  /** Anteil des Absatzes, der als Prosa übrig bleibt; darunter besteht er überwiegend aus Code. */
  ratio: number;
  rawLength: number;
}

function candidates(raw: string): Candidate[] {
  return paragraphs(raw)
    .map((paragraph) => {
      const trimmed = paragraph.replace(/\s+/g, " ").trim();
      const spoken = toProse(paragraph);
      // Jeder Absatz ist eine Aussage: ohne Satzzeichen am Ende bekommt er einen Punkt.
      const prose = /[.!?…]$/.test(spoken) ? spoken : `${spoken}.`;
      return { prose, ratio: spoken.length / Math.max(1, trimmed.length), rawLength: trimmed.length };
    })
    .filter((entry) => entry.prose !== ".");
}

export const SUMMARY_MAX_CHARS = 180;
export const SUMMARY_MAX_SENTENCES = 2;
/** Absätze bis zu dieser Länge zählen immer als verständlich. */
const MIN_CODE_LINE = 30;

/**
 * Kurzfassung einer Agent-Nachricht: bis zu zwei ganze Sätze, bevorzugt aus einer
 * eigenen Zusammenfassung des Agenten, und Absätze übersprungen, die überwiegend aus
 * Code bestehen. Leere Zeichenkette, wenn nichts Gesprochenes übrig bleibt.
 */
export function shortVersion(raw: string, maxChars = SUMMARY_MAX_CHARS): string {
  const lines = candidates(summarySection(raw) ?? raw);
  const understood = lines.filter((c) => c.rawLength <= MIN_CODE_LINE || c.ratio >= 0.5);
  for (const pool of [understood, lines]) {
    const text = leadSentences(pool.map((c) => c.prose).join(" "), maxChars, SUMMARY_MAX_SENTENCES);
    if (text !== "") return text;
  }
  return "";
}

/** Sitzungsname für die Stimme: Unterstriche werden gesprochen, nicht buchstabiert. */
export function speakableName(name: string): string {
  return name.replace(/_+/g, " ").trim();
}
