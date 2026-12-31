import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { es } from '@/words/es';
import { plural, relative, showDay } from './dates';
import { showIn, t } from './language';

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
        for (const m of inside.matchAll(new RegExp(`(?<![=!]= ?)${text}`, 'g'))) if (!Object.hasOwn(es, plain(m))) missing.add(plain(m));
      for (const m of code.matchAll(new RegExp(`(?<![\\w.])plural\\([^'"\\n]*?, ${text}\\)`, 'g')))
        for (const word of [plain(m), `${plain(m)}s`]) if (!Object.hasOwn(es, word)) missing.add(word);
    }
    expect([...missing]).toEqual([]);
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
