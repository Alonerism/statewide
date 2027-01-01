import { useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Data, Repair } from '@/data/types';
import { closedRepairs, MONTHS, NOTHING, SPLITS, workersOn, type Pick } from '@/lib/closed';
import { money, plural, showDay } from '@/lib/dates';
import { groupRepairs, spentOn } from '@/lib/find';
import { say, t } from '@/lib/language';
import { costOf, unitName } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { REPAIR_TYPES, SHORT_TYPES, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon, typeIcons } from '@/ui/kind';
import { BuildingName } from '@/ui/BuildingName';
import { StoryDialog } from '@/ui/Story';
import { Totals } from '@/ui/Totals';

const PAGE = 50;
/** What was unfolded, so Back from an apartment finds the list as long as it was. */
const unfolded = new Map<string, number>();
const spans: Record<(typeof MONTHS)[number], string> = { 1: say('1 month'), 3: say('3 months'), 6: say('6 months'), 12: say('1 year'), 0: say('All time') };
const splits: Record<(typeof SPLITS)[number], string> = { '': say('One list'), building: say('By building'), unit: say('By apartment'), worker: say('By worker'), type: say('By type'), year: say('By year') };

/** Everything that is finished: what was done, where, when, by whom and for how much. Every limit works together with the others. */
export function ClosedRepairs({ data, pick, onPick }: { data: Data; pick: Pick; onPick: (part: Partial<Pick>) => void }) {
  const list = closedRepairs(data, pick);
  // Each menu counts what the other limits leave over, so nobody picks something that shows nothing.
  const forWorkers = closedRepairs(data, { ...pick, worker: '' });
  const workers = new Map<string, { name: string; n: number }>();
  for (const r of forWorkers) for (const name of new Set(workersOn(r).map((w) => w.trim()))) {
    const key = name.toLowerCase();
    workers.set(key, { name: workers.get(key)?.name ?? name, n: (workers.get(key)?.n ?? 0) + 1 });
  }
  if (pick.worker && !workers.has(pick.worker.toLowerCase())) workers.set(pick.worker.toLowerCase(), { name: pick.worker, n: 0 });
  const forTypes = closedRepairs(data, { ...pick, type: '' });
  const limited = Boolean(pick.building || pick.worker || pick.type || pick.months || pick.text.trim());
  const groups = pick.by ? groupRepairs(data, list, pick.by) : [];
  return (
    <div className="closed-repairs">
      <div className="closed-search">
        <Search aria-hidden />
        <input type="search" aria-label={t('Search closed repairs')} placeholder={t('Search by problem, apartment, worker or work order number')} value={pick.text} onChange={(e) => onPick({ text: e.target.value })} />
      </div>
      <div className="closed-picks">
        <div className="spans" role="group" aria-label={t('How far back')}>
          {MONTHS.map((m) => <button key={m} type="button" aria-pressed={pick.months === m} onClick={() => onPick({ months: m })}>{t(spans[m])}</button>)}
        </div>
        <select aria-label={t('Worker')} value={pick.worker.toLowerCase()} onChange={(e) => onPick({ worker: workers.get(e.target.value)?.name ?? '' })}>
          <option value="">{t('All workers')}</option>
          {[...workers].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([key, w]) => <option key={key} value={key}>{w.name} ({w.n})</option>)}
        </select>
        <select aria-label={t('Group')} value={pick.by} onChange={(e) => onPick({ by: e.target.value as Pick['by'] })}>
          {SPLITS.map((s) => <option key={s} value={s}>{t(splits[s])}</option>)}
        </select>
      </div>
      <div className="type-picks" role="group" aria-label={t('Kind of repair')}>
        {REPAIR_TYPES.map((x) => {
          const Icon = typeIcons[x.id];
          const n = forTypes.filter((r) => typeOf(r) === x.id).length;
          return <button key={x.id} type="button" className={`type-${x.id}`} aria-pressed={pick.type === x.id} disabled={!n && pick.type !== x.id} onClick={() => onPick({ type: pick.type === x.id ? '' : (x.id as RepairType) })}><Icon aria-hidden /> {t(SHORT_TYPES[x.id])} <small>{n}</small></button>;
        })}
      </div>
      <p className="facts found-line" role="status"><b>{plural(list.length, 'closed repair')}</b>{spentOn(list) > 0 && `, ${t('{cost} in material', { cost: money(spentOn(list)) })}`}{limited && <button type="button" className="link" onClick={() => onPick({ ...NOTHING, by: pick.by })}><X aria-hidden /> {t('Clear all')}</button>}</p>
      {!list.length && <p className="empty">{limited ? t('Nothing fits all of this. Clear one of the choices above.') : t('No closed repairs here yet.')}</p>}
      {list.length > 0 && (pick.by ? groups.map((g, i) => (
        <details className="fold" key={`${pick.by}${g.id}`} open={(unfolded.get(`fold ${pick.by}${g.id}`) ?? Number(i === 0)) > 0} onToggle={(e) => unfolded.set(`fold ${pick.by}${g.id}`, Number(e.currentTarget.open))}>
          <summary><span className="place"><b>{g.name}</b><small>{plural(g.repairs.length, 'repair')}</small></span><span className="num">{money(g.spent)}</span></summary>
          <Table id={`${JSON.stringify(pick)}${g.id}`} data={data} list={g.repairs} />
        </details>
      )) : <Table key={JSON.stringify(pick)} id={JSON.stringify(pick)} data={data} list={list} />)}
      <Totals repairs={list} />
    </div>
  );
}

function Table({ id, data, list }: { id: string; data: Data; list: Repair[] }) {
  const [shown, setShown] = useState(unfolded.get(id) ?? PAGE);
  const [story, setStory] = useState<Repair | null>(null);
  return (
    <>
      <table className="closed-table">
        <thead><tr><th>{t('Repair')}</th><th>{t('Where')}</th><th>{t('Who')}</th><th>{t('Closed on')}</th><th className="n">{t('Hours')}</th><th className="n">{t('Material')}</th></tr></thead>
        <tbody>
          {list.slice(0, shown).map((r) => {
            const b = data.buildings.find((x) => x.id === r.buildingId);
            const hours = [...(r.earlier ?? []), r].reduce((n, v) => n + (v.hours ?? 0), 0);
            return (
              <tr key={r.id}>
                <td><button type="button" onClick={() => setStory(r)}><KindIcon title={r.title} type={r.type} /><span><b>{titleShown(r.title)}</b><small>{r.workDone || t('Work order {n}', { n: r.number })}</small></span></button></td>
                <td><a className="where" href={r.unitId ? `#unit-${r.unitId}` : `#building-${r.buildingId}`}><BuildingName building={b} /><small>{unitName(data, r.unitId)}</small></a></td>
                <td>{r.worker}</td>
                <td className="day">{showDay(r.doneOn!)}</td>
                <td className="n">{hours || ''}</td>
                <td className="n">{costOf(r) !== null && money(costOf(r)!)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {list.length > shown && <button className="quiet" onClick={() => { unfolded.set(id, shown + PAGE); setShown(shown + PAGE); }}>{t('Show more of {n}', { n: list.length })}</button>}
      {story && <StoryDialog data={data} repair={story} onClose={() => setStory(null)} />}
    </>
  );
}
