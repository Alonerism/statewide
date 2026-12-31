import { useState } from 'react';
import { CalendarDays, Check, List, UsersRound } from 'lucide-react';
import { LINKS, addNote, addPhotos, deleteRepair, finishWork, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { addDays, daysBetween, money, plural, relative, showDay, today } from '@/lib/dates';
import { unitName, workersOf } from '@/lib/logic';
import { REPAIR_TYPES, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon } from '@/ui/kind';
import { go } from '@/lib/route';
import { Back, DeleteButton, Dialog, Field, Form, Status } from '@/ui/bits';
import { PhotoInput, Photos } from '@/ui/Photos';
import { VisitCalendar, WorkerBoard } from '@/ui/RepairViews';
import { FinishForm, WorkForm } from '@/ui/forms';
import { PassOn } from '@/ui/PassOn';
import { toast } from '@/ui/toast';
import { Verdict } from './Check';

export function Repairs({ data, view }: { data: Data; view: string }) {
  const [building, setBuilding] = useState('');
  const open = data.repairs.filter((r) => r.status !== 'done' && (!building || r.buildingId === building));
  const at = view === 'workers' || view === 'calendar' ? view : 'list';
  const tab = (id: string) => ({ href: id === 'list' ? '#repairs' : `#repairs-${id}`, 'aria-current': at === id ? ('page' as const) : undefined });
  const oldest = (a: Repair, b: Repair) => a.reportedOn.localeCompare(b.reportedOn);
  const urgentFirst = (a: Repair, b: Repair) => Number(b.urgent) - Number(a.urgent);
  const fresh = open.filter((r) => r.status === 'new').sort((a, b) => urgentFirst(a, b) || oldest(a, b));
  const groups: [string, Repair[]][] = [
    ['New, pass these on', fresh],
    ['Passed on', open.filter((r) => r.status === 'scheduled').sort((a, b) => urgentFirst(a, b) || (a.scheduledOn ?? '9').localeCompare(b.scheduledOn ?? '9'))],
    ['Finished, to check this week', open.filter((r) => r.status === 'review').sort(oldest)],
  ];
  return (
    <main className={at === 'list' ? 'column' : undefined}>
      <h1>Open repairs</h1>
      <div className="views">
        <nav className="chips links" aria-label="Repair views">
          <a {...tab('list')}><List /> List</a>
          <a {...tab('workers')}><UsersRound /> Workers</a>
          <a {...tab('calendar')}><CalendarDays /> Calendar</a>
        </nav>
        <select aria-label="Building" value={building} onChange={(e) => setBuilding(e.target.value)}>
          <option value="">All buildings</option>
          {data.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {at === 'workers' && <WorkerBoard data={data} repairs={open} />}
      {at === 'calendar' && <VisitCalendar data={data} repairs={open} />}
      {at === 'list' && !open.length && <p className="empty">No open repairs here.</p>}
      {at === 'list' && groups.filter(([, list]) => list.length).map(([name, list]) => (
        <section className="year" key={name}>
          <h3>{name}<small>{list.length}</small></h3>
          {list === fresh && <PassOn data={data} repairs={fresh} />}
          {list[0].status === 'review' && <p className="facts"><a href="#check">Open the weekly check</a></p>}
          <ul className="rows">
            {list.map((r) => (
              <li key={r.id}>
                <a href={`#repair-${r.id}`}>
                  <KindIcon title={r.title} type={r.type} hot={r.urgent} />
                  <span className="grow">
                    <b>{r.title}</b>
                    <small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. {r.worker ? `${r.worker}. ` : ''}Sent {relative(r.reportedOn)}</small>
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

function Assign({ data, repair: r, onSaved }: { data: Data; repair: Repair; onSaved: () => void }) {
  const [worker, setWorker] = useState(r.worker);
  const [on, setOn] = useState(r.scheduledOn ?? (r.urgent ? today() : ''));
  const days: [string, string][] = [['Today', today()], ['Tomorrow', addDays(today(), 1)]];
  return (
    <Form submit="Save" onSubmit={() => {
      if (updateRepair(r.id, { worker: worker.trim(), scheduledOn: on || null, status: 'scheduled' })) onSaved();
    }}>
      <div className="two">
        <div className="choice">
          <Field label="Who will fix it?" value={worker} onChange={setWorker} suggestions={workersOf(data)} />
          <div className="chips" role="group" aria-label="Workers you use most">
            {workersOf(data).slice(0, 3).map((w) => <button key={w} type="button" aria-pressed={worker === w} onClick={() => setWorker(w)}>{w}</button>)}
          </div>
        </div>
        <div className="choice">
          <Field label="When?" type="date" value={on} onChange={setOn} />
          <div className="chips" role="group" aria-label="Quick dates">
            {days.map(([label, day]) => <button key={day} type="button" aria-pressed={on === day} onClick={() => setOn(day)}>{label}</button>)}
          </div>
        </div>
      </div>
    </Form>
  );
}

export function RepairPage({ data, repair: r }: { data: Data; repair: Repair }) {
  const [open, setOpen] = useState<'finish' | 'work' | 'assign' | null>(null);
  const [note, setNote] = useState('');
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  const where = unitName(data, r.unitId);
  const before = data.repairs.filter((x) => x.id !== r.id && x.unitId === r.unitId && x.buildingId === r.buildingId && x.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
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

      <section className="card next">
        {open === 'assign' && r.status !== 'review' && r.status !== 'done' ? (
          <><h2>Who and when</h2><Assign data={data} repair={r} onSaved={() => setOpen(null)} /></>
        ) : r.status === 'new' ? (
          <>
            <h2>{r.sentBack ? 'Still open: pass it on again' : 'Next: pass it on'}</h2>
            <p>{r.sentBack || (LINKS ? 'Copies a ready message with a link where the worker reports back.' : 'Copies a ready message to paste in a text.')}</p>
            <PassOn data={data} repairs={[r]} />
            <div className="acts more">
              <button className="quiet" onClick={() => setOpen('assign')}>Set who and when</button>
              <button className="quiet" onClick={() => setOpen('work')}>Already fixed</button>
            </div>
          </>
        ) : r.status === 'scheduled' && (
          <>
            <h2>{r.scheduledOn ? `${r.worker || 'Someone'} ${missed ? 'was due' : 'is going'} ${showDay(r.scheduledOn, false)}` : `Passed on${r.worker && ` to ${r.worker}`}`}</h2>
            <p>{missed ? 'The visit date has passed. Was it fixed?' : LINKS ? 'You will see it here when the worker reports it finished.' : 'Waiting for the worker to finish.'}</p>
            <div className="acts">
              <button className="primary" onClick={() => setOpen('work')}><Check /> It is finished</button>
              <PassOn data={data} repairs={[r]} again />
              <button className="quiet" onClick={() => setOpen('assign')}>Set who and when</button>
            </div>
          </>
        )}
        {r.status === 'review' && (
          <>
            <h2>Finished. Is it really fixed?</h2>
            <Verdict data={data} repair={r} />
            <div className="acts more"><button className="quiet" onClick={() => setOpen('work')}>Edit the report</button></div>
          </>
        )}
        {r.status === 'done' && (
          <>
            <h2>Fixed {showDay(r.doneOn!)}</h2>
            {r.workDone && <p>{r.workDone}</p>}
            <p className="facts">{[r.worker && `By ${r.worker}`, r.cost !== null && money(r.cost), r.hours != null && plural(r.hours, 'hour'), r.approvedBy && `closed by ${r.approvedBy}`, r.doneOn! > r.reportedOn ? `${plural(daysBetween(r.reportedOn, r.doneOn!), 'day')} after it was sent in` : 'the same day'].filter(Boolean).join(', ')}</p>
            <div className="acts">
              <button onClick={() => setOpen('finish')}>{r.cost === null ? 'Add the cost' : 'Edit'}</button>
              <button className="quiet" onClick={() => updateRepair(r.id, { status: 'new', doneOn: null, scheduledOn: null })}>Reopen</button>
            </div>
          </>
        )}
      </section>

      {(r.details || r.photos.length > 0 || unit?.tenant) && <h2>The report</h2>}
      {r.details && <p className="report">{r.details}</p>}
      {unit?.tenant && <p className="report">Tenant: {unit.tenant}{unit.phone && <>, <a href={`tel:${unit.phone}`}>{unit.phone}</a></>}</p>}
      <Photos photos={r.photos} />
      {r.status !== 'done' && (
        <>
          <PhotoInput photos={[]} onChange={(p) => addPhotos(r.id, p)} />
          <label className="check"><input type="checkbox" checked={r.urgent} onChange={(e) => updateRepair(r.id, { urgent: e.target.checked })} /> This is urgent</label>
        </>
      )}
      <label className="type">Type
        <select value={typeOf(r)} onChange={(e) => updateRepair(r.id, { type: e.target.value as RepairType })}>
          {REPAIR_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </label>

      <h2>Notes</h2>
      <p className="facts">The building manager can read these.</p>
      {r.notes.length > 0 && (
        <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}{n.by && <small>{n.by}</small>}</span></div></li>)}</ul>
      )}
      <form className="inline" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; addNote(r.id, note.trim()); setNote(''); }}>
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
      {open === 'finish' && <FinishForm data={data} repair={r} onClose={() => setOpen(null)} />}
      {open === 'work' && (
        <Dialog title={r.status === 'review' ? 'Edit the report' : `Finished: ${r.title}`} onClose={() => setOpen(null)}>
          <p className="facts">{place}. Fill this in when the worker calls or texts you instead of using the link.</p>
          <WorkForm repair={r} submit="Save" suggestions={workersOf(data)} onSend={async (work, photos) => {
            const ok = await finishWork(r.id, work, photos);
            if (ok) { setOpen(null); toast('Saved. It is in the weekly check.'); }
            return ok;
          }} />
        </Dialog>
      )}
    </main>
  );
}
