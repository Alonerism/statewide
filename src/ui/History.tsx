import { useState } from 'react';
import { Printer } from 'lucide-react';
import { getHistory, type HistoryItem } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { money, showDay, yearOf } from '@/lib/dates';
import { typeOf, type RepairType } from '@/lib/repairTypes';
import type { Data } from '@/data/types';
import { KindIcon } from './kind';
import { Status } from './bits';
import { Timeline } from './Timeline';
import { say, t } from '@/lib/language';

/** Fewer repairs than this read faster as the list alone. */
const WORTH_A_CHART = 3;

type Filter = 'all' | 'building' | 'units' | 'insurance';
const filters: [Filter, string][] = [
  ['all', say('Everything')],
  ['building', say('Whole building')],
  ['units', say('Apartments')],
  ['insurance', say('Insurance')],
];

const passes = (i: HistoryItem, f: Filter) =>
  f === 'all' ||
  (f === 'insurance' && i.kind === 'insurance') ||
  (f === 'units' && i.unitId !== null) ||
  (f === 'building' && i.kind !== 'insurance' && i.unitId === null);

/** Year by year record of a building, or of one apartment when unitId is given. */
export function History({ data, buildingId, unitId }: { data: Data; buildingId: string; unitId?: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setType] = useState<RepairType | null>(null);
  const all = getHistory(data, buildingId, unitId);
  const shown = all.filter((i) => passes(i, filter));
  const repairs = shown.flatMap((i) => i.repair ?? []);
  /** A type stays picked only while the chart still has a row for it. */
  const type = repairs.some((r) => typeOf(r) === picked) ? picked : null;
  const items = type ? shown.filter((i) => i.repair && typeOf(i.repair) === type) : shown;
  const years = [...new Set(items.map((i) => yearOf(i.on)))];
  return (
    <>
      {unitId === undefined && all.length > 0 && (
        <div className="chips" role="group" aria-label={t('Show')}>
          {filters.map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{t(label)}</button>
          ))}
        </div>
      )}
      {repairs.length >= WORTH_A_CHART && <Timeline data={data} repairs={repairs} showUnit={unitId === undefined} type={type} onType={setType} />}
      {items.length > 0 && <button className="quiet print" onClick={() => print()}><Printer /> {t('Print this history')}</button>}
      {!items.length && <p className="empty">{t('Nothing recorded yet. Past repairs can be added too, with the date they were done.')}</p>}
      {years.map((y) => {
        const list = items.filter((i) => yearOf(i.on) === y);
        // Insurance is far bigger than any repair, so the two never go into one number.
        const paid = filter === 'insurance' ? 'insurance' : 'repair';
        const total = list.reduce((sum, i) => sum + (i.kind === paid ? i.cost ?? 0 : 0), 0);
        return (
          <section className="year" key={y}>
            <h3>{y}{total > 0 && <small>{t(paid === 'repair' ? '{cost} on repairs' : '{cost} on insurance', { cost: money(total) })}</small>}</h3>
            <ul className="rows">
              {list.map((i) => {
                const body = (
                  <>
                    <KindIcon title={i.title} type={i.repair?.type} kind={i.kind === 'repair' ? undefined : i.kind} hot={i.open && i.repair?.urgent} />
                    <span className="grow">
                      <b>{titleShown(i.title)}</b>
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
