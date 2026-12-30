import { useState } from 'react';
import { getHistory, type HistoryItem } from '@/lib/logic';
import { money, showDay, yearOf } from '@/lib/dates';
import type { Data } from '@/data/types';
import { KindIcon } from './kind';
import { Status } from './bits';

type Filter = 'all' | 'building' | 'units' | 'insurance';
const filters: [Filter, string][] = [
  ['all', 'Everything'],
  ['building', 'Whole building'],
  ['units', 'Apartments'],
  ['insurance', 'Insurance'],
];

const passes = (i: HistoryItem, f: Filter) =>
  f === 'all' ||
  (f === 'insurance' && i.kind === 'insurance') ||
  (f === 'units' && i.unitId !== null) ||
  (f === 'building' && i.kind !== 'insurance' && i.unitId === null);

/** Year by year record of a building, or of one apartment when unitId is given. */
export function History({ data, buildingId, unitId }: { data: Data; buildingId: string; unitId?: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const items = getHistory(data, buildingId, unitId).filter((i) => passes(i, filter));
  const years = [...new Set(items.map((i) => yearOf(i.on)))];
  return (
    <>
      {unitId === undefined && (
        <div className="chips" role="group" aria-label="Show">
          {filters.map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
      )}
      {!items.length && <p className="empty">Nothing recorded yet. Past repairs can be added too, with the date they were done.</p>}
      {years.map((y) => {
        const list = items.filter((i) => yearOf(i.on) === y);
        const total = list.reduce((sum, i) => sum + (i.cost ?? 0), 0);
        return (
          <section className="year" key={y}>
            <h3>{y}{total > 0 && <small>{money(total)}</small>}</h3>
            <ul className="rows">
              {list.map((i) => {
                const body = (
                  <>
                    <KindIcon title={i.title} kind={i.kind === 'repair' ? undefined : i.kind} hot={i.open && i.repair?.urgent} />
                    <span className="grow">
                      <b>{i.title}</b>
                      <small><time dateTime={i.on}>{showDay(i.on, false)}</time>. {unitId === undefined && i.kind !== 'insurance' && `${i.where}. `}{i.detail}</small>
                    </span>
                    {i.open && i.repair ? <Status repair={i.repair} /> : i.cost !== null && <span className="num">{money(i.cost)}</span>}
                  </>
                );
                return <li key={i.id}>{i.repair ? <a href={`#repair-${i.repair.id}`}>{body}</a> : <div>{body}</div>}</li>;
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
