/**
 * Spracherkennung für Gesprochenes (BUG-0022, EPIC-P19): entscheidet Deutsch oder
 * Englisch aus Stoppwörtern und Wortformen — nie aus Code, Pfaden oder Namen, die
 * vorher entfallen. Ohne Beweis gilt die eingestellte Sprache.
 */
import { stripNonSpeech } from "./speech-text.ts";

export type SpeechLanguage = "de" | "en";

export interface LanguageScore {
  de: number;
  en: number;
}

/** Wörter, die es in beiden Sprachen gibt (`was`, `also`, `am`, `in`, `will`, `die`, `war`, `hat`), fehlen in beiden Listen. */
const GERMAN = new Set(
  (
    "aber auch auf aus bei bis dann dass dem des dich dir doch du einem einen einer es für habe haben hatte hier ihm ihn ihnen ich im ins ist ja kein keine kann " +
    "machen macht gibt kommt geht läuft stehen steht liegt zeigt heißt braucht fehlt gilt hängt mit muss nach nicht noch nun nur oder ohne seit sich sind über um und vom von vor " +
    "weil wenn wer wird wir wo wurde wurden zu zum zur zwischen mehr sehr schon wieder gerne bitte sonst selbst allein ebenfalls genau ganz ziemlich wirklich eigentlich " +
    "insbesondere sobald soweit während statt trotz jedoch sondern entweder bereits erneut dieser diese dieses welche welcher welches mein dein unser euer ihre mich uns euch " +
    "wen wem wozu wofür wobei womit hiermit deswegen deshalb daher somit zudem weiterhin hingegen nämlich zwar werden sollen sollte wollen wollte darf dürfen konnte mussten hatten " +
    "bist immer nie jemand etwas nichts alles viele wenig genug heute morgen gestern jetzt später früher trotzdem dennoch stattdessen allerdings vielmehr eher genauso andere " +
    "anderen anderes ihrem unserem deinem keinem einige manche beide jede jedem jeden dagegen damit dabei davon darauf darin daran daraus dazu unter hinter gegenüber innerhalb " +
    "außerhalb anhand gegen ohnehin leider vielleicht natürlich irgendwas irgendwie irgendwo wieso warum weshalb wann woher wohin tun tue tust gehen kommen sehen geben nehmen " +
    "sagen wissen echt fertig ordner datei fehler"
  )
    .split(" ")
    .filter((word) => word !== ""),
);

const ENGLISH = new Set(
  (
    "about above after again against all already although always among an and any anyone are around back be because been before being below between both but by can cannot could " +
    "did do does doing done down during each else enough even every everyone few first for from further get gets got had has have having he hence here herself him himself his how " +
    "however if into is it its itself just least let made make many may me might more most much must my myself nor not now of off often on once only or other our ours out over own " +
    "please rather same shall should since some someone such than that the their theirs them themselves then there these they this those through thus to too under until up upon us very " +
    "we were what when where whether which while who whom whose why with within without would yet you your yours " +
    "added removed renamed created deleted skipped passed passes failed fixed ready done thanks looks works tested changed merged updated running broken missing needed found clean good"
  )
    .split(" ")
    .filter((word) => word !== ""),
);

const CONTRACTION = /'(?:s|t|re|ve|ll|d|m)$/u;
/** Mittelword `Ich`, `Datei`, `Konflikt` — im Englischen wären das Eigennamen. */
const CAPITALIZED = /^\p{Lu}\p{Ll}{3,}$/u;
const GERMAN_PARTICIPLE = /^ge\p{L}{3,}(?:t|en)$/u;
const GERMAN_ENDING = /(?:ung|lich|keit|heit|isch|ieren|tät)$/u;
const ENGLISH_ENDING = /\p{L}{3,}(?:ed|ing)$/u;
const WORD_OR_END = /[\p{L}]['’\p{L}]*(?:-[\p{L}]['’\p{L}]*)*|[.!?…]+/gu;

/** Zählt Belege je Sprache; 0/0 heißt: kein Beweis. */
export function languageScore(text: string): LanguageScore {
  let de = 0;
  let en = 0;
  let umlauts = 0;
  let contractions = 0;
  let germanForms = 0;
  let englishForms = 0;
  let capitals = 0;
  let sentenceStart = true;
  for (const match of stripNonSpeech(text).matchAll(WORD_OR_END)) {
    const token = match[0];
    if (/^[.!?…]+$/.test(token)) {
      sentenceStart = true;
      continue;
    }
    const atStart = sentenceStart;
    sentenceStart = false;
    token.split("-").forEach((word, index) => {
      const lower = word.toLowerCase();
      if (GERMAN.has(lower)) de += 1;
      if (ENGLISH.has(lower)) en += 1;
      if (umlauts < 4 && /[äöüß]/u.test(lower)) {
        de += 0.5;
        umlauts += 1;
      }
      if (contractions < 3 && CONTRACTION.test(lower)) {
        en += 1;
        contractions += 1;
      }
      if (germanForms < 4 && (GERMAN_PARTICIPLE.test(lower) || GERMAN_ENDING.test(lower))) {
        de += 0.5;
        germanForms += 1;
      }
      if (englishForms < 4 && ENGLISH_ENDING.test(lower)) {
        en += 0.5;
        englishForms += 1;
      }
      if (!atStart && index === 0 && capitals < 2 && CAPITALIZED.test(word) && !ENGLISH.has(lower)) {
        de += 1;
        capitals += 1;
      }
    });
  }
  return { de, en };
}

/** Sprache des gesprochenen Textes; bei Gleichstand oder ohne Belege die eingestellte. */
export function speechLanguage(text: string, fallback: SpeechLanguage): SpeechLanguage {
  const { de, en } = languageScore(text);
  if (de === en) return fallback;
  return de > en ? "de" : "en";
}
