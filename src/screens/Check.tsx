import { useState } from 'react';
import { Check as Tick, Phone } from 'lucide-react';
import { closeRepair, sendBack } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { money, plural, relative } from '@/lib/dates';
import { unitName } from '@/lib/logic';
import { Field, Form } from '@/ui/bits';
import { Photos } from '@/ui/Photos';
import { toast } from '@/ui/toast';

const managerFor = (data: Data, r: Repair) => data.managers.find((m) => m.buildingIds.includes(r.buildingId));

/** What the worker reported, what the manager said, and the two answers: closed, or still open. */
export function Verdict({ data, repair: r }: { data: Data; repair: Repair }) {
  const [reason, setReason] = useState<string | null>(null);
  const name = managerFor(data, r)?.name.split(' ')[0] ?? 'The manager';
  const facts = [r.worker, r.finishedOn && `finished ${relative(r.finishedOn)}`, r.cost !== null && `${money(r.cost)} in material`, r.hours != null && plural(r.hours, 'hour')].filter(Boolean).join(', ');
  return (
    <>
      {r.workDone && <p>{r.workDone}</p>}
      {facts && <p className="facts">{facts}</p>}
      {r.managerSays && <p><span className={`tag ${r.managerSays === 'yes' ? 'yes' : 'urgent'}`}>{name} says it is {r.managerSays === 'yes' ? 'fixed' : 'not fixed'}</span></p>}
      {reason === null ? (
        <div className="acts even">
          <button className={r.managerSays === 'no' ? undefined : 'primary'} onClick={() => { if (closeRepair(r)) toast('Closed and added to the history'); }}><Tick /> Closed</button>
          <button onClick={() => setReason('')}>Still open</button>
        </div>
      ) : (
        <Form submit="Keep it open" onSubmit={() => { sendBack(r.id, reason.trim()); toast('Still open. It is back with the new requests.'); }} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>Cancel</button>}>
          <Field label="What is still wrong?" required value={reason} onChange={setReason} autoFocus />
        </Form>
      )}
    </>
  );
}

/** One call per manager: everything reported finished in their buildings, closed or kept open while talking. */
export function Check({ data }: { data: Data }) {
  const finished = data.repairs.filter((r) => r.status === 'review');
  const running = data.repairs.filter((r) => r.status === 'scheduled');
  const groups = [...data.managers, null]
    .map((m) => {
      const mine = (r: Repair) => (managerFor(data, r) ?? null) === m;
      // What the manager calls unfixed comes first, what they already confirmed last.
      const rank = (r: Repair) => (r.managerSays === 'no' ? 0 : r.managerSays === 'yes' ? 2 : 1);
      return { m, list: finished.filter(mine).sort((a, b) => rank(a) - rank(b)), waiting: running.filter(mine) };
    })
    .filter((g) => g.list.length);
  const place = (r: Repair) => `${data.buildings.find((b) => b.id === r.buildingId)?.name}, ${unitName(data, r.unitId)}`;
  return (
    <main className="column">
      <h1>Weekly check</h1>
      <p className="facts">{finished.length ? `${plural(finished.length, 'finished job')} to check. Call each manager and mark every job.` : 'Everything finished has been checked.'}</p>
      {!groups.length && <p className="empty">Finished work shows up here by itself.</p>}
      {groups.map(({ m, list, waiting }) => {
        const sure = list.filter((r) => r.managerSays === 'yes');
        return (
          <section className="call" key={m?.id ?? 'none'}>
            <header>
              <h2>{m?.name ?? 'No manager set'}<small>{plural(list.length, 'job')}</small></h2>
              {m?.phone && <a className="button" href={`tel:${m.phone}`}><Phone /> {m.phone}</a>}
            </header>
            {sure.length > 1 && <button onClick={() => { sure.forEach(closeRepair); toast(`${sure.length} closed`); }}><Tick /> Close the {sure.length} that {m?.name.split(' ')[0]} confirmed</button>}
            {list.map((r) => (
              <article className="card" key={r.id}>
                <div><h3><a href={`#repair-${r.id}`}>{r.title}</a></h3><small>{place(r)}</small></div>
                <Photos photos={r.photos} />
                <Verdict data={data} repair={r} />
              </article>
            ))}
            {waiting.length > 0 && (
              <details className="fold">
                <summary><b>Not finished yet</b><span className="num">{waiting.length}</span></summary>
                <ul className="rows">{waiting.map((r) => <li key={r.id}><a href={`#repair-${r.id}`}><span className="grow"><b>{r.title}</b><small>{place(r)}. {r.worker && `${r.worker}. `}Sent {relative(r.reportedOn)}</small></span></a></li>)}</ul>
              </details>
            )}
          </section>
        );
      })}
    </main>
  );
}
