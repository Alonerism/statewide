import { X } from 'lucide-react';
import { useState } from 'react';
import type { Data, Repair } from '@/data/types';
import { money, plural, showDay } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { findRepairs, findRoute, groupRepairs, partsOf, place, readFind, summary, without, type GroupBy } from '@/lib/find';
import { costOf } from '@/lib/logic';
import { BuildingName } from '@/ui/BuildingName';
import { say, t } from '@/lib/language';
import { repairDay } from '@/lib/timeline';
import { go } from '@/lib/route';
import { Status } from '@/ui/bits';
import { KindIcon } from '@/ui/kind';

const PAGE = 50;
const groups: [GroupBy | '', string][] = [['', say('One list')], ['building', say('By building')], ['unit', say('By apartment')], ['worker', say('By worker')], ['type', say('By type')], ['year', say('By year')]];

/** Repairs that match what was asked for. The address holds the whole search, so it can be sent to someone or gone back to. */
export function Found({ data, find }: { data: Data; find: string }) {
  const f = readFind(find);
  const list = findRepairs(data, f);
  const parts = partsOf(data, f);
  return (
    <main className="column found">
      <h1>{t('Repairs found')}</h1>
      <p className="facts" role="status">{summary(list)}</p>
      <div className="views">
        {parts.length > 0 && (
          <div className="chips" role="group" aria-label={t('What this list is limited to')}>
            {parts.map((p) => <button key={p.key} type="button" aria-label={t('Take away: {what}', { what: p.text })} onClick={() => go(findRoute(without(f, p.key)))}>{p.text} <X aria-hidden /></button>)}
          </div>
        )}
        <select aria-label={t('Group')} value={f.by ?? ''} onChange={(e) => go(findRoute({ ...f, by: (e.target.value || undefined) as GroupBy | undefined }))}>
          {groups.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
      </div>
      {!list.length && <p className="empty">{t('Take away a limit above to see more.')}</p>}
      {f.by ? groupRepairs(data, list, f.by).map((g, i) => (
        <details className="fold" key={`${f.by}${g.id}`} open={i === 0}>
          <summary><span className="place"><b>{g.name}</b><small>{plural(g.repairs.length, 'repair')}</small></span>{g.spent > 0 && <span className="num">{money(g.spent)}</span>}</summary>
          <Rows data={data} list={g.repairs} />
        </details>
      )) : <Rows key={find} data={data} list={list} />}
    </main>
  );
}

function Rows({ data, list }: { data: Data; list: Repair[] }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="rows">
        {list.slice(0, shown).map((r) => (
          <li key={r.id}>
            <a href={`#repair-${r.id}`}>
              <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
              <span className="grow"><b>{titleShown(r.title)}</b><small><BuildingName building={data.buildings.find((b) => b.id === r.buildingId)} />, {place(data, r)}. {r.worker && `${r.worker}. `}{showDay(repairDay(r))}</small></span>
              {r.status !== 'done' ? <Status repair={r} /> : costOf(r) !== null && <span className="num">{money(costOf(r)!)}</span>}
            </a>
          </li>
        ))}
      </ul>
      {list.length > shown && <button type="button" className="quiet" onClick={() => setShown(shown + PAGE)}>{t('Show more of {n}', { n: list.length })}</button>}
    </>
  );
}
