import { useState } from 'react';
import { CalendarDays, Check, CircleCheck, List, UsersRound } from 'lucide-react';
import { addNote, addPhotos, deleteRepair, finishWork, reopenRepair, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today } from '@/lib/dates';
import { byName, costOf, unitName, workersOf } from '@/lib/logic';
import { CorrectRepair, EarlierVisits, TenantThen } from '@/ui/RepairExtras';
import { REPAIR_TYPES, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon } from '@/ui/kind';
import { go } from '@/lib/route';
import { Back, DeleteButton, Dialog, Status } from '@/ui/bits';
import { PhotoInput, Photos } from '@/ui/Photos';
import { VisitCalendar, WorkerBoard } from '@/ui/RepairViews';
import { FinishForm, WorkForm } from '@/ui/forms';
import { SendJob, WorkerPicker, toldText } from '@/ui/Assign';
import { PassOn } from '@/ui/PassOn';
import { toast } from '@/ui/toast';
import { useKept } from '@/ui/useKept';
import { Verdict } from './Check';

export function Repairs({ data, view }: { data: Data; view: string }) {
  const [building, setBuilding] = useState('');
  /** New requests that wait. Everything else goes into the message. */
  const [held, setHeld] = useState<string[]>([]);
  const open = data.repairs.filter((r) => r.status !== 'done' && (!building || r.buildingId === building));
  const at = view === 'workers' || view === 'calendar' || view === 'closed' ? view : 'list';
  const tab = (id: string) => ({ href: id === 'list' ? '#repairs' : `#repairs-${id}`, 'aria-current': at === id ? ('page' as const) : undefined });
  const oldest = (a: Repair, b: Repair) => a.reportedOn.localeCompare(b.reportedOn);
  const urgentFirst = (a: Repair, b: Repair) => Number(b.urgent) - Number(a.urgent);
  const fresh = open.filter((r) => r.status === 'new').sort((a, b) => urgentFirst(a, b) || oldest(a, b));
  const groups: [string, Repair[]][] = [
    ['New, pass these on', fresh],
    ['Passed on', open.filter((r) => r.status === 'scheduled').sort((a, b) => urgentFirst(a, b) || oldest(a, b))],
    ['Finished, to check this week', open.filter((r) => r.status === 'review').sort(oldest)],
  ];
  return (
    <main className={at === 'list' || at === 'closed' ? 'column' : undefined}>
      <div className="title">
        <h1>{at === 'closed' ? 'Closed repairs' : 'Open repairs'}</h1>
        {at === 'workers' && <a className="button" href="#workers">Add or edit workers</a>}
      </div>
      <div className="views">
        <nav className="chips links" aria-label="Repair views">
          <a {...tab('list')}><List /> List</a>
          <a {...tab('workers')}><UsersRound /> Workers</a>
          <a {...tab('calendar')}><CalendarDays /> Calendar</a>
          <a {...tab('closed')}><CircleCheck /> Closed</a>
        </nav>
        <select aria-label="Building" value={building} onChange={(e) => setBuilding(e.target.value)}>
          <option value="">All buildings</option>
          {[...data.buildings].sort(byName).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {at === 'closed' && <Closed data={data} building={building} />}
      {at === 'workers' && <WorkerBoard data={data} repairs={open} />}
      {at === 'calendar' && <VisitCalendar data={data} repairs={open} />}
      {at === 'list' && !open.length && <p className="empty">No open repairs here.</p>}
      {at === 'list' && groups.filter(([, list]) => list.length).map(([name, list]) => (
        <section className="year" key={name}>
          <h3>{name}<small>{list.length}</small></h3>
          {list === fresh && <PassOn data={data} repairs={fresh.filter((r) => !held.includes(r.id))} />}
          {list[0].status === 'review' && <p className="facts"><a href="#check">Open the weekly check</a></p>}
          <ul className="rows">
            {list.map((r) => (
              <li key={r.id} className={list === fresh && fresh.length > 1 ? 'pickable' : undefined}>
                {list === fresh && fresh.length > 1 && <input type="checkbox" aria-label={`Pass on ${r.title}`} checked={!held.includes(r.id)} onChange={(e) => setHeld(e.target.checked ? held.filter((x) => x !== r.id) : [...held, r.id])} />}
                <a href={`#repair-${r.id}`}>
                  <KindIcon title={r.title} type={r.type} hot={r.urgent} />
                  <span className="grow">
                    <b>{r.title}</b>
                    <small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. {r.worker ? `${r.worker}. ` : r.status === 'scheduled' ? 'No worker yet. ' : ''}Sent {relative(r.reportedOn)}</small>
                  </span>
                  <Status repair={r} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

const PAGE = 50;

/** Everything that is finished, to look up what was done, when and by whom. */
function Closed({ data, building }: { data: Data; building: string }) {
  const [text, setText] = useState('');
  const [shown, setShown] = useState(PAGE);
  const words = text.toLowerCase().split(/\s+/).map((w) => w.replace(/^#(?=\d)/, '')).filter(Boolean);
  const place = (r: Repair) => `${data.buildings.find((b) => b.id === r.buildingId)?.name}, ${unitName(data, r.unitId)}`;
  const list = data.repairs
    .filter((r) => r.status === 'done' && (!building || r.buildingId === building))
    .filter((r) => {
      const all = [r.number, r.title, r.details, r.workDone, r.worker, place(r), showDay(r.doneOn!)].join(' ').toLowerCase();
      // "7" is worker 7 or apartment 7, not every address with a 7 in it.
      return words.every((w) => (/^\d+$/.test(w) ? new RegExp(`(^|\\D)${w}(\\D|$)`).test(all) : all.includes(w)));
    })
    .sort((a, b) => b.doneOn!.localeCompare(a.doneOn!) || b.number - a.number);
  return (
    <>
      <input type="search" aria-label="Search closed repairs" placeholder="Worker, problem, apartment or work order number" value={text} onChange={(e) => { setText(e.target.value); setShown(PAGE); }} />
      {!list.length && <p className="empty">{words.length ? 'Nothing matches.' : 'No closed repairs here yet.'}</p>}
      <ul className="rows">
        {list.slice(0, shown).map((r) => (
          <li key={r.id}>
            <a href={`#repair-${r.id}`}>
              <KindIcon title={r.title} type={r.type} />
              <span className="grow"><b>{r.title}</b><small>{place(r)}. {r.worker && `${r.worker}. `}{showDay(r.doneOn!)}. Work order {r.number}</small></span>
              {r.cost !== null && <span className="num">{money(r.cost)}</span>}
            </a>
          </li>
        ))}
      </ul>
      {list.length > shown && <button className="quiet" onClick={() => setShown(shown + PAGE)}>Show more of {list.length}</button>}
    </>
  );
}

const steps: [Repair['status'], string][] = [['new', 'Sent in'], ['scheduled', 'Passed on'], ['review', 'Finished'], ['done', 'Closed']];

export function Steps({ repair }: { repair: Repair }) {
  const at = steps.findIndex(([s]) => s === repair.status);
  return (
    <ol className="steps">
      {steps.map(([s, label], i) => (
        <li key={s} className={i < at || repair.status === 'done' ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
          <i>{i < at || repair.status === 'done' ? <Check /> : i + 1}</i>{label}
        </li>
      ))}
    </ol>
  );
}

export function RepairPage({ data, repair: r }: { data: Data; repair: Repair }) {
  const [open, setOpen] = useState<'finish' | 'work' | 'assign' | null>(null);
  const [note, setNote] = useKept(`statewide-office-note-${r.id}`, '');
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  const where = unitName(data, r.unitId);
  const before = data.repairs.filter((x) => x.id !== r.id && x.unitId === r.unitId && x.buildingId === r.buildingId && x.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const to = data.dispatchers?.[0];
  const manager = data.managers.find((m) => m.buildingIds.includes(building.id));
  const place = `${building.name}, ${where}`;
  const missed = r.status === 'scheduled' && r.scheduledOn !== null && r.scheduledOn < today();

  return (
    <main className="column">
      <Back href={unit ? `unit-${unit.id}` : `building-${building.id}`}>{unit ? `${building.name}, apt ${unit.label}` : building.name}</Back>
      <div className="title lead">
        <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
        <div className="grow">
          <h1>{r.title}</h1>
          <p className="facts">{building.name}, {where}. Sent by {r.reportedBy} {relative(r.reportedOn)}. Work order {r.number}.</p>
        </div>
      </div>
      <Steps repair={r} />

      <div className="sides">
        <section className="card next">
          {open === 'assign' && r.status !== 'review' && r.status !== 'done' ? (
            <>
              <h2>Who and when</h2>
              <WorkerPicker data={data} repair={r} />
              {r.worker && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
              <div className="acts more"><button className="quiet" onClick={() => setOpen(null)}>Close</button></div>
            </>
          ) : r.status === 'new' ? (
            <>
              <h2>{r.sentBack ? 'Still open: pass it on again' : 'Next: pass it on'}</h2>
              <p>{r.sentBack || (to ? `It goes to ${to.name}, who picks the worker.` : 'Copies a ready message with a link where the worker reports back.')}</p>
              <div className="acts">
                <PassOn data={data} repairs={[r]} />
                <button className="quiet" onClick={() => setOpen('assign')}>Set who and when</button>
                <button className="quiet" onClick={() => setOpen('work')}>Already fixed</button>
              </div>
            </>
          ) : r.status === 'scheduled' && (
            <>
              <h2>{r.scheduledOn ? `${r.worker || 'Someone'} ${missed ? 'was due' : 'is going'} ${showDay(r.scheduledOn, false)}` : `Passed on${r.worker && ` to ${r.worker}`}`}</h2>
              {r.stuck && <p className="note back-note"><b>{r.worker || 'The worker'} can’t finish yet</b><br />{r.stuck}</p>}
              <p>{missed ? 'The visit date has passed. Was it fixed?' : r.worker ? `${toldText(r)}. You will see it here when it is finished.` : to ? `${to.name} is picking a worker.` : 'You will see it here when the worker reports it finished.'}</p>
              <div className="acts">
                <button className="primary" onClick={() => setOpen('work')}><Check /> It is finished</button>
                {!to && <PassOn data={data} repairs={[r]} again />}
                <button className="quiet" onClick={() => setOpen('assign')}>Set who and when</button>
                {!r.worker && <button className="quiet" onClick={() => updateRepair(r.id, { status: 'new' })}>Not passed on after all</button>}
              </div>
            </>
          )}
          {r.status === 'review' && (
            <>
              <h2>Finished. Is it really fixed?</h2>
              <Verdict repair={r} />
              <div className="acts more"><button className="quiet" onClick={() => setOpen('work')}>Edit the report</button></div>
            </>
          )}
          {r.status === 'done' && (
            <>
              <h2>Fixed {showDay(r.doneOn!)}</h2>
              {r.workDone && <p>{r.workDone}</p>}
              <p className="facts">{[r.worker && `By ${r.worker}`, costOf(r) !== null && money(costOf(r)!), r.hours != null && plural(r.hours, 'hour'), r.approvedBy && `closed by ${r.approvedBy}`, r.doneOn! > r.reportedOn ? `${plural(daysBetween(r.reportedOn, r.doneOn!), 'day')} after it was sent in` : 'the same day'].filter(Boolean).join(', ')}</p>
              <div className="acts">
                <button onClick={() => setOpen('finish')}>{r.cost === null ? 'Add the cost' : 'Edit'}</button>
                <button className="quiet" onClick={() => reopenRepair(r)}>Reopen</button>
              </div>
            </>
          )}
        </section>

        <aside className="card about-job" aria-label="About this repair">
          <dl>
            {unit && <div><dt>Tenant</dt><dd>{unit.tenant || 'Vacant'}{unit.phone && <a href={`tel:${unit.phone}`}>{unit.phone}</a>}</dd></div>}
            {manager && <div><dt>Building manager</dt><dd>{manager.name}{manager.phone && <a href={`tel:${manager.phone}`}>{manager.phone}</a>}</dd></div>}
          </dl>
          <TenantThen repair={r} unit={unit} />
          <label className="field">Type
            <select value={typeOf(r)} onChange={(e) => updateRepair(r.id, { type: e.target.value as RepairType })}>
              {REPAIR_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          {r.status !== 'done' && <label className="check"><input type="checkbox" checked={r.urgent} onChange={(e) => updateRepair(r.id, { urgent: e.target.checked })} /> This is urgent</label>}
          <CorrectRepair data={data} repair={r} />
        </aside>

        <div className="rest">
          <EarlierVisits repair={r} />

          {(r.details || r.photos.length > 0) && <h2>The report</h2>}
          {r.details && <p className="report">{r.details}</p>}
          <Photos photos={r.photos} />
          {r.status !== 'done' && <PhotoInput photos={[]} onChange={(p) => addPhotos(r.id, p)} />}

          <h2>Notes</h2>
          <p className="facts">The building manager can read these.</p>
          {r.notes.length > 0 && (
            <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}{n.by && <small>{n.by}</small>}</span></div></li>)}</ul>
          )}
          <form className="inline" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; const text = note.trim(); setNote(''); void addNote(r.id, text).then((ok) => { if (!ok) setNote(text); }); }}>
            <input id="note" aria-label="New note" placeholder="Write a note" value={note} onChange={(e) => setNote(e.target.value)} />
            <button>Add note</button>
          </form>

          {before.length > 0 && (
            <>
              <h2>{unit ? 'Fixed before in this apartment' : 'Fixed before in this building'}</h2>
              <ul className="rows">
                {before.slice(0, 5).map((x) => (
                  <li key={x.id}><a href={`#repair-${x.id}`}><KindIcon title={x.title} type={x.type} /><span className="grow"><b>{x.title}</b><small>{showDay(x.doneOn!)}. {x.workDone}</small></span></a></li>
                ))}
              </ul>
            </>
          )}
          <p className="end"><DeleteButton what="repair" onDelete={() => { go(unit ? `unit-${unit.id}` : `building-${building.id}`); deleteRepair(r.id); }} /></p>
        </div>
      </div>
      {open === 'finish' && <FinishForm data={data} repair={r} onClose={() => setOpen(null)} />}
      {open === 'work' && (
        <Dialog title={r.status === 'review' ? 'Edit the report' : `Finished: ${r.title}`} onClose={() => setOpen(null)}>
          <p className="facts">{place}. Fill this in when the worker calls or texts you instead of using the link.</p>
          <WorkForm key={r.id} repair={r} submit="Save" suggestions={workersOf(data)} onSend={async (work, photos, was) => {
            const ok = await finishWork(r.id, work, photos, was);
            if (ok) { setOpen(null); toast('Saved. It is in the weekly check.'); }
            return ok;
          }} />
        </Dialog>
      )}
    </main>
  );
}
