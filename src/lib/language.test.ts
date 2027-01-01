import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { es } from '@/words/es';
import { claude } from '@/words/es/claude';
import { dispatch } from '@/words/es/dispatch';
import { insurance } from '@/words/es/insurance';
import { office } from '@/words/es/office';
import { places } from '@/words/es/places';
import { repairs } from '@/words/es/repairs';
import { review } from '@/words/es/review';
import { sending } from '@/words/es/sending';
import { server } from '@/words/es/server';
import { shared } from '@/words/es/shared';
import { plural, relative, showDay } from './dates';
import { heard, showIn, t } from './language';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [path.join(dir, f.name)] : []));
const text = /(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/.source;
const plain = (m: RegExpMatchArray, i = 1) => (m[i] ?? m[i + 1]).replace(/\\(.)/g, '$1');
const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();

describe('Spanish', () => {
  afterEach(() => showIn('en'));

  it('is there for every text on the screens', () => {
    const missing = new Set<string>();
    for (const f of files('src')) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '');
      // Also finds t(open ? 'Close' : 'Open').
      for (const [, inside] of code.matchAll(new RegExp(`(?<![\\w.])(?:t|say|rich)\\(((?:[^()'"\`{]|${text.replaceAll('(', '(?:').replaceAll('(?:?:', '(?:')})+)`, 'g')))
        for (const m of inside.replace(new RegExp(`[=!]== ?${text}`, 'g'), '').matchAll(new RegExp(text, 'g'))) if (!Object.hasOwn(es, plain(m))) missing.add(plain(m));
      for (const m of code.matchAll(new RegExp(`(?<![\\w.])plural\\([^'"\\n]*?, ${text}\\)`, 'g')))
        for (const word of [plain(m), `${plain(m)}s`]) if (!Object.hasOwn(es, word)) missing.add(word);
    }
    expect([...missing]).toEqual([]);
  });
  it('is there for what the server answers', () => {
    const missing = files('server').flatMap((f) => [...readFileSync(f, 'utf8').replaceAll('\\u2019', '’').matchAll(new RegExp(`(?:stop\\(\\d+, |UnreadableFile\\(|(?:CLOSED|OWNER_ONLY|NO_ENTRY) = |keepFile\\(c, \\[[^\\]]*\\], )${text}`, 'g'))].map((m) => plain(m)));
    expect(missing.filter((x) => !Object.hasOwn(es, x))).toEqual([]);
    showIn('es');
    expect([heard('3 of 12 apartments would change at once.'), heard('b1, apartment 2: could not read the rent “12x”.'), heard('Ramon says so.')])
      .toEqual(['3 de 12 apartamentos cambiarían de una vez.', 'b1, apartamento 2: no se pudo leer la renta “12x”.', 'Ramon says so.']);
  });
  it('says one thing in one way', () => {
    // Two parts that translate the same English text differently would change each other's page.
    const all = [claude, dispatch, insurance, office, places, repairs, review, sending, server, shared];
    expect(all.flatMap((part, i) => Object.keys(part).filter((k) => all.some((other, j) => j > i && Object.hasOwn(other, k) && other[k] !== part[k])))).toEqual([]);
  });
  it('fills in the same values as the English', () => {
    expect(Object.entries(es).filter(([en, other]) => holes(en) !== holes(other)).map(([en]) => en)).toEqual([]);
  });
  it('changes texts, dates and counts together', () => {
    expect([t('Undo'), relative('2026-12-28', '2026-12-31'), showDay('2026-12-05')]).toEqual(['Undo', '3 days ago', 'Dec 5, 2026']);
    showIn('es');
    expect([t('Undo'), relative('2026-12-28', '2026-12-31'), t('Not translated {n}', { n: 2 })]).toEqual(['Deshacer', 'hace 3 días', 'Not translated 2']);
    expect(showDay('2026-12-05')).toMatch(/dic/);
    expect([plural(1, 'apartment'), plural(3, 'apartment')]).toEqual(['1 apartamento', '3 apartamentos']);
  });
});
