import { useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { addNote, addPhotos, addRepair, sendForReview } from '@/data/store';
import type { Data, Manager, Photo, Repair } from '@/data/types';
import { relative, showDay, today } from '@/lib/dates';
import { floors, unitName } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, Field, Form } from '@/ui/bits';
import { PhotoInput, Photos } from '@/ui/Photos';

/** What a manager needs to know, in their words rather than the office's. */
function progress(r: Repair): [string, string] {
  if (r.status === 'done') return ['done', 'Done'];
  if (r.status === 'review') return ['review', 'Office is checking'];
  if (r.scheduledOn) return ['open', `Visit ${showDay(r.scheduledOn, false)}`];
  if (r.status === 'scheduled') return ['open', 'Worker assigned'];
  return ['sent', 'Sent to office'];
}

const Progress = ({ repair }: { repair: Repair }) => {
  const [kind, text] = progress(repair);
  return <span className={`tag ${kind}`}>{text}</span>;
};

/** Everything a building manager sees: their own buildings, one button, and their requests. */
export function ManagerApp({ data, manager, route }: { data: Data; manager: Manager; route: string }) {
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  const repairs = data.repairs.filter((r) => manager.buildingIds.includes(r.buildingId));
  const [page, id] = route.split('-');
  const repair = page === 'repair' ? repairs.find((r) => r.id === id) : undefined;
  return (
    <>
      <header className="bar"><a className="logo" href="#home">StateWide</a><span className="who">{manager.name}</span></header>
      {repair ? <Request key={repair.id} data={data} repair={repair} sent={route.endsWith('-sent')} />
        : page === 'report' ? <Report data={data} manager={manager} />
        : <Requests data={data} repairs={repairs} />}
    </>
  );
}

function Requests({ data, repairs }: { data: Data; repairs: Repair[] }) {
  const [older, setOlder] = useState(false);
  const newest = (a: Repair, b: Repair) => b.reportedOn.localeCompare(a.reportedOn) || b.number - a.number;
  const open = repairs.filter((r) => r.status !== 'done').sort(newest);
  const done = repairs.filter((r) => r.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const list = (items: Repair[]) => (
    <ul className="rows">
      {items.map((r) => (
        <li key={r.id}>
          <a href={`#repair-${r.id}`}>
            <span className="grow"><b>{r.title}</b><small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}</small></span>
            <Progress repair={r} />
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <main className="phone">
      <a className="button primary big" href="#report"><Plus /> Report a problem</a>
      <h2>Your requests</h2>
      {open.length ? list(open) : <p className="empty">Nothing is open right now.</p>}
      {done.length > 0 && <><h2>Done</h2>{list(older ? done : done.slice(0, 3))}</>}
      {done.length > 3 && <button className="quiet" onClick={() => setOlder(!older)}>{older ? 'Show fewer' : `Show all ${done.length}`}</button>}
    </main>
  );
}

function Report({ data, manager }: { data: Data; manager: Manager }) {
  const mine = data.buildings.filter((b) => manager.buildingIds.includes(b.id));
  const [building, setBuilding] = useState(mine.length === 1 ? mine[0].id : '');
  /** undefined until picked, null for the whole building. */
  const [unit, setUnit] = useState<string | null | undefined>();
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [missing, setMissing] = useState('');
  const b = mine.find((x) => x.id === building);

  const send = () => {
    if (!b) return setMissing('Pick the building.');
    if (unit === undefined) return setMissing('Pick the apartment, or the whole building.');
    const id = addRepair({
      buildingId: b.id, unitId: unit, title: title.trim(), details: details.trim(), urgent, status: 'new', worker: '',
      scheduledOn: null, reportedOn: today(), doneOn: null, workDone: '', cost: null, reportedBy: manager.name, photos,
    });
    go(`repair-${id}-sent`);
  };

  return (
    <main className="phone">
      <Back href="home">Your requests</Back>
      <h1>Report a problem</h1>
      <Form submit="Send to the office" onSubmit={send}>
        <fieldset>
          <legend>Which building?</legend>
          <div className="chips">
            {mine.map((x) => <button key={x.id} type="button" aria-pressed={building === x.id} onClick={() => { setBuilding(x.id); setUnit(undefined); setMissing(''); }}>{x.name}</button>)}
          </div>
        </fieldset>
        {b && (
          <fieldset>
            <legend>Where?</legend>
            <div className={`pick paint-${b.color % 5}`}>
              {floors(data.units.filter((u) => u.buildingId === b.id)).map((row, i) => (
                <div key={i}>{row.map((u) => <button key={u.id} type="button" aria-pressed={unit === u.id} aria-label={`Apartment ${u.label}`} onClick={() => { setUnit(u.id); setMissing(''); }}>{u.label}</button>)}</div>
              ))}
              <div><button type="button" aria-pressed={unit === null} onClick={() => { setUnit(null); setMissing(''); }}>Whole building or shared area</button></div>
            </div>
          </fieldset>
        )}
        <Field label="What is wrong?" required value={title} onChange={setTitle} hint="A few words, such as leak under the sink." />
        <Field label="Your report" rows={4} value={details} onChange={setDetails} hint="When it started, how bad it is, when someone can come in." />
        <PhotoInput photos={photos} onChange={setPhotos} />
        <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgent, needs someone today</label>
        {missing && <p role="alert" className="bad">{missing}</p>}
      </Form>
    </main>
  );
}

function Request({ data, repair: r, sent }: { data: Data; repair: Repair; sent: boolean }) {
  const [finishing, setFinishing] = useState(false);
  const [workDone, setWorkDone] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState('');
  const open = r.status === 'new' || r.status === 'scheduled';
  return (
    <main className="phone">
      <Back href="home">Your requests</Back>
      {sent && r.status === 'new' && <p className="note"><b>The office has your request.</b> You can follow it here.</p>}
      <h1>{r.title}</h1>
      <p className="facts"><Progress repair={r} /> {data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. Sent {relative(r.reportedOn)}.</p>
      {r.details && <p className="report">{r.details}</p>}
      <Photos photos={r.photos} />
      {r.worker && r.status !== 'done' && <p className="report">Worker: {r.worker}</p>}
      {!open && r.workDone && <div className="card"><b>What was done</b><p>{r.workDone}</p></div>}

      {open && !finishing && <button className="big" onClick={() => setFinishing(true)}><Check /> The work is finished</button>}
      {open && finishing && (
        <div className="card">
          <h2>The work is finished</h2>
          <Form submit="Send for the office to OK" aside={<button type="button" className="quiet" onClick={() => setFinishing(false)}>Cancel</button>}
            onSubmit={() => { sendForReview(r.id, workDone.trim(), photos); setFinishing(false); }}>
            <Field label="What was done?" rows={3} required value={workDone} onChange={setWorkDone} autoFocus />
            <PhotoInput after photos={photos} onChange={setPhotos} />
          </Form>
        </div>
      )}

      {(open || r.notes.length > 0) && <h2>Notes</h2>}
      {r.notes.length > 0 && <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}</span></div></li>)}</ul>}
      {open && (
        <>
          <Form submit="Add note" onSubmit={() => { if (note.trim()) addNote(r.id, note.trim()); setNote(''); }}>
            <Field label="Tell the office something new" required value={note} onChange={setNote} />
          </Form>
          <PhotoInput photos={[]} onChange={(p) => addPhotos(r.id, p)} />
        </>
      )}
    </main>
  );
}
