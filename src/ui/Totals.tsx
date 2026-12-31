import type { ReactNode } from 'react';
import type { Repair } from '@/data/types';
import { money, plural } from '@/lib/dates';
import { t } from '@/lib/language';
import { costOf } from '@/lib/logic';
import { REPAIR_TYPES, SHORT_TYPES, typeOf } from '@/lib/repairTypes';
import { KindIcon } from './kind';

type Line = { id: string; icon: ReactNode; label: string; count: number; cost: number };

/**
 * Each kind of repair with its number and material cost, a line, and the total of the totals.
 * `more` adds lines that are not repairs, such as insurance, and counts them in.
 */
export function Totals({ repairs, more = [] }: { repairs: Repair[]; more?: Line[] }) {
  const kinds = REPAIR_TYPES.map(({ id }): Line => {
    const mine = repairs.filter((r) => typeOf(r) === id);
    return { id, icon: <KindIcon title="" type={id} />, label: t(SHORT_TYPES[id]), count: mine.length, cost: mine.reduce((sum, r) => sum + (costOf(r) ?? 0), 0) };
  });
  const lines = [...kinds, ...more].filter((l) => l.count);
  if (!lines.length) return null;
  const all = (key: 'count' | 'cost') => lines.reduce((sum, l) => sum + l[key], 0);
  const unknown = repairs.filter((r) => costOf(r) === null).length;
  return (
    <table className="sum-up" aria-label={t('Each kind and the total')}>
      <caption>{[t('Repairs count material only'), unknown > 0 && t('{repairs} without a cost', { repairs: plural(unknown, 'repair') })].filter(Boolean).join('. ')}.</caption>
      <tbody>{lines.map((l) => <tr key={l.id}><th scope="row"><span>{l.icon}{l.label}</span></th><td>{l.count}</td><td>{money(l.cost)}</td></tr>)}</tbody>
      <tfoot><tr><th scope="row">{t('Total')}</th><td>{all('count')}</td><td>{money(all('cost'))}</td></tr></tfoot>
    </table>
  );
}
