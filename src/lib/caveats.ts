import { lineText, type Paper } from './paper';

export interface Caveat { page: number; text: string }

/** What matters in the fine print of an apartment building. A sentence counts for the first subject it fits. */
const SUBJECTS: RegExp[] = [
  /\b(vacan\w+|unoccupied)\b/i,
  /\b(leak\w*|seep\w*)\b.*\b(days?|weeks?|months?|continu\w+|repeated\w*)\b|\b(continu\w+|repeated\w*)\b.*\b(leak\w*|seep\w*)\b/i,
  /\bprotective (safeguards?|devices?)\b|\b(smoke (alarms?|detectors?)|fire alarms?|sprinklers?|fire extinguishers?)\b/i,
  /\broofs?\b|\broofing\b/i,
  /\b(aluminum wiring|knob.and.tube|fuse boxes?|electrical (wiring|system|panel)s?)\b/i,
  /\b(mold|fungi|fungus)\b/i,
  /\b(asbestos|lead paint|bed ?bugs?)\b/i,
  /\b(dogs?|animals?)\b/i,
  /\b(assault|battery|firearms?)\b/i,
  /\b(habitability|evict\w+|rent control)\b/i,
  /\b(short.term rentals?|home.sharing)\b/i,
  /\b(renovation|under construction|contractors?)\b/i,
  /\bcoinsurance\b/i,
  /\b(notify|notice)\b.*\b(within|prompt\w*|days?|hours?)\b|\bprompt notice\b/i,
];
/** Only a sentence that limits something or asks something of us is a caveat. */
const LIMITS = /\b(not|no|nothing|none|only|unless|exclud\w+|limit\w*|must|less|more than|within|subject to|required?|provided that)\b/i;

/** Whole sentences of the fine print that are worth a look, one for each subject. The office picks the ones to keep. */
export function caveatsIn(paper: Paper, most = 8): Caveat[] {
  const found = new Map<number, Caveat>();
  for (const page of new Set(paper.map((l) => l.page))) {
    // A heading is not part of the sentence below it.
    const text = paper.filter((l) => l.page === page).map(lineText).map((x) => (/\p{Ll}/u.test(x) ? x : '\n')).join(' ');
    for (const part of text.split(/\n|(?<=[a-z\d)”"][.!?])\s+(?=[“"(]?\p{Lu})/u)) {
      const sentence = part.replace(/\s+/g, ' ').trim();
      if (sentence.length < 25 || sentence.length > 320 || !/[.!?]$/.test(sentence) || !LIMITS.test(sentence)) continue;
      const subject = SUBJECTS.findIndex((re) => re.test(sentence));
      if (subject >= 0 && !found.has(subject)) found.set(subject, { page, text: sentence });
    }
  }
  return [...found.entries()].sort(([a], [b]) => a - b).slice(0, most).map(([, c]) => c);
}
