import { es, server } from '@/words/es';

export type Language = 'en' | 'es';

export const LANGUAGE_KEY = 'statewide-language';
/** The server reads some of the same files, without a page. It always speaks English. */
const page = (globalThis as { document?: { documentElement: { lang: string } } }).document;
const listeners = new Set<() => void>();

function start(): Language {
  if (!page) return 'en';
  try {
    const kept = JSON.parse(localStorage.getItem(LANGUAGE_KEY) ?? '""');
    if (kept === 'en' || kept === 'es') return kept;
  } catch {
    // Storage is blocked. The device's own language decides.
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

let language = start();
const label = () => { if (page) page.documentElement.lang = language; };
label();

/** Writes one text in this language, whatever is on screen. `write` must not wait for anything, or others would see the change. */
export function inLanguage<T>(other: Language, write: () => T): T {
  const now = language;
  language = other;
  try {
    return write();
  } finally {
    language = now;
  }
}

export const currentLanguage = () => language;
/** For dates and times that the browser writes out. */
export const locale = () => (language === 'es' ? 'es-US' : 'en-US');

/** Changes the whole page at once, and is kept on this device. data/store.ts also keeps it for the person who is signed in. */
export function showIn(next: Language) {
  if (next === language) return;
  language = next;
  label();
  try {
    localStorage.setItem(LANGUAGE_KEY, JSON.stringify(next));
  } catch {
    // Only lasts until the page closes.
  }
  listeners.forEach((l) => l());
}

export const onLanguage = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

/** `{name}` in a text is replaced by the value of that name. */
export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, k) => String(values[k] ?? all));

/**
 * The text in the language on screen. The English text is written where it is used, and its Spanish stands in src/words/es.
 * A test finds texts without Spanish, so write them out: t('Open {n} files', { n }), not t(`Open ${n} files`).
 * Spanish often needs another form of the same words, such as for something feminine. t('Vacant#many') has its own Spanish, and
 * nobody sees what is after the #.
 */
export const t = (text: string, values: Record<string, string | number> = {}): string => fill((language === 'es' && Object.hasOwn(es, text) && es[text]) || text.replace(/#\w+$/, ''), values);

/** Marks a text in a list or constant, where it is read once. Pass it to t() when it is shown. */
export const say = <T extends string>(text: T): T => text;

const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** For a text that comes from the server with its numbers and names already in it. Others stay as they are. */
export function heard(text: string): string {
  if (language !== 'es' || Object.hasOwn(es, text)) return t(text);
  for (const pattern of Object.keys(server)) {
    if (!pattern.includes('{')) continue;
    const found = text.match(new RegExp(`^${pattern.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? `(?<${part}>.+?)` : plain(part))).join('')}$`));
    if (found) return t(pattern, found.groups);
  }
  return text;
}
