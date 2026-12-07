export type SpeechLanguage = "de" | "en";

const german = new Set("aber als auch auf aus bei bis bitte bin dann das dein deine dem den der des deutsch die dir doch du ein eine einen einer er es fertig für geht habe haben hat heute hier ich im ins ist ihr jetzt kein keine mit nach nicht noch nur oder schon sehr sich sie sind über um und vom von vor war was weil wenn werde wird wir wo wurde wurden zu zum zur".split(" "));
const english = new Set("about after all also am an and are as at be been before both but by can could did does done english for from had has have here how into is it its just may my new now of on only or our please ready should so some than that the their them then there these they this those through to today until us very was we were what when where which who will with would you your".split(" "));

/** Detect prose, leaving names, code and ambiguous short strings to the selected language. */
export function speechLanguage(text: string, fallback: SpeechLanguage): SpeechLanguage {
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`|https?:\/\/\S+/gu, " ");
  const words = prose.toLowerCase().match(/\p{L}+/gu) ?? [];
  let de = 0;
  let en = 0;
  for (const word of words) {
    if (german.has(word)) de += 1;
    if (english.has(word)) en += 1;
    if (/[äöüß]/u.test(word)) de += 2;
  }
  return de === en ? fallback : de > en ? "de" : "en";
}
