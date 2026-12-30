import { useEffect, useState } from 'react';
import { ArrowLeft, Check, DoorOpen, Droplets, Flame, Lightbulb, Plus, Refrigerator, type LucideIcon } from 'lucide-react';
import { addNote, addPhotos, addRepair, sendForReview } from '@/data/store';
import type { Data, Manager, Photo, Repair } from '@/data/types';
import { relative, showDay, today } from '@/lib/dates';
import { floors, unitName } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, Field, Form } from '@/ui/bits';
import { KindIcon } from '@/ui/kind';
import { Logo } from '@/ui/Logo';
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
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span>{manager.name}</span></header>
      {repair ? <Request key={repair.id} data={data} repair={repair} sent={route.endsWith('-sent')} />
        : page === 'report' ? <Report data={data} manager={manager} />
        : <Requests data={data} repairs={repairs} name={manager.name} />}
    </>
  );
}

function Requests({ data, repairs, name }: { data: Data; repairs: Repair[]; name: string }) {
  const [older, setOlder] = useState(false);
  const newest = (a: Repair, b: Repair) => b.reportedOn.localeCompare(a.reportedOn) || b.number - a.number;
  const open = repairs.filter((r) => r.status !== 'done').sort(newest);
  const done = repairs.filter((r) => r.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const list = (items: Repair[]) => (
    <ul className="rows">
      {items.map((r) => (
        <li key={r.id}>
          <a href={`#repair-${r.id}`}>
            <KindIcon title={r.title} hot={r.urgent && r.status !== 'done'} />
            <span className="grow"><b>{r.title}</b><small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}</small></span>
            <Progress repair={r} />
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <main className="phone">
      <section className="hello">
        <h1>Hi {name.split(' ')[0]}</h1>
        <p>Something broken? Send it with photos and the office takes it from there.</p>
        <a className="button orange big" href="#report"><Plus /> Report a problem</a>
      </section>
      <h2>Your requests</h2>
      {open.length ? list(open) : <p className="empty">Nothing is open right now.</p>}
      {done.length > 0 && <><h2>Done</h2>{list(older ? done : done.slice(0, 3))}</>}
      {done.length > 3 && <button className="quiet" onClick={() => setOlder(!older)}>{older ? 'Show fewer' : `Show all ${done.length}`}</button>}
    </main>
  );
}

const problems: [string, LucideIcon][] = [
  ['Leak', Droplets], ['No heat', Flame], ['No power', Lightbulb], ['Clogged drain', Droplets], ['Door or lock', DoorOpen], ['Appliance broken', Refrigerator],
];

/** An unsent report stays on the phone, so a locked screen or a closed page loses nothing. */
interface Draft { building: string; unit: string | null; title: string; details: string; photos: Photo[]; urgent: boolean; step: 1 | 2 | 3 }
const draftKey = (managerId: string) => `statewide-draft-${managerId}`;

function readDraft(managerId: string): Partial<Draft> {
  try {
    return JSON.parse(localStorage.getItem(draftKey(managerId)) ?? '{}') as Partial<Draft>;
  } catch {
    return {};
  }
}

function clearDraft(managerId: string) {
  try {
    localStorage.removeItem(draftKey(managerId));
  } catch {
    // Nothing was stored.
  }
}

/** Three short steps, so each phone screen asks one thing. */
function Report({ data, manager }: { data: Data; manager: Manager }) {
  const mine = data.buildings.filter((b) => manager.buildingIds.includes(b.id));
  const [saved] = useState(() => readDraft(manager.id));
  const [step, setStep] = useState(saved.step ?? 1);
  const [building, setBuilding] = useState(saved.building ?? mine[0]?.id ?? '');
  const [unit, setUnit] = useState(saved.unit ?? null);
  const [title, setTitle] = useState(saved.title ?? '');
  const [details, setDetails] = useState(saved.details ?? '');
  const [photos, setPhotos] = useState(saved.photos ?? []);
  const [urgent, setUrgent] = useState(saved.urgent ?? false);
  useEffect(() => {
    const draft: Draft = { building, unit, title, details, photos, urgent, step };
    try {
      localStorage.setItem(draftKey(manager.id), JSON.stringify(draft));
    } catch {
      // No room or no storage: the report still works while the page is open.
    }
  }, [manager.id, building, unit, title, details, photos, urgent, step]);
  const b = mine.find((x) => x.id === building);
  if (!b) return <main className="phone"><p className="empty">No building is assigned to you yet. Ask the office to add one.</p></main>;

  const show = (n: 1 | 2 | 3) => { setStep(n); scrollTo(0, 0); };
  const pick = (id: string | null) => { setUnit(id); show(2); };
  const where = `${b.name}, ${unitName(data, unit)}`;
  const send = () => {
    const id = addRepair({
      buildingId: b.id, unitId: unit, title: title.trim(), details: details.trim(), urgent, status: 'new', worker: '',
      scheduledOn: null, reportedOn: today(), doneOn: null, workDone: '', cost: null, reportedBy: manager.name, photos,
    });
    clearDraft(manager.id);
    go(`repair-${id}-sent`);
  };

  return (
    <main className="phone">
      {step === 1 ? <a className="back" href="#home" onClick={() => setTimeout(() => clearDraft(manager.id))}><ArrowLeft /> Cancel</a> : <button className="back" onClick={() => show(step === 3 ? 2 : 1)}><ArrowLeft /> Back</button>}
      <p className="progress" role="img" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</p>

      {step === 1 && (
        <>
          <h1>Where is it?</h1>
          {mine.length > 1 && (
            <div className="chips" role="group" aria-label="Building">
              {mine.map((x) => <button key={x.id} type="button" aria-pressed={building === x.id} onClick={() => setBuilding(x.id)}>{x.name}</button>)}
            </div>
          )}
          <div className={`pick paint-${b.color % 5}`} role="group" aria-label="Apartment">
            {floors(data.units.filter((u) => u.buildingId === b.id)).map((row, i) => (
              <div key={i}>{row.map((u) => <button key={u.id} type="button" aria-label={`Apartment ${u.label}`} onClick={() => pick(u.id)}>{u.label}</button>)}</div>
            ))}
            <div><button type="button" className="shared" onClick={() => pick(null)}>Whole building or shared area</button></div>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1>What is wrong?</h1>
          <p className="facts">{where}</p>
          <div className="problems" role="group" aria-label="Common problems">
            {problems.map(([name, Icon]) => <button key={name} type="button" aria-pressed={title === name} onClick={() => setTitle(name)}><Icon />{name}</button>)}
          </div>
          <Form submit="Next" onSubmit={() => show(3)}>
            <Field label="Or say it in a few words" required value={title} onChange={setTitle} />
            <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgent, needs someone today</label>
          </Form>
        </>
      )}

      {step === 3 && (
        <>
          <h1>Add photos</h1>
          <p className="facts">{title}. {where}</p>
          <Form submit="Send to the office" onSubmit={send}>
            <PhotoInput photos={photos} onChange={setPhotos} />
            <Field label="Your report" rows={4} value={details} onChange={setDetails} hint="When it started, how bad it is, when someone can come in." />
          </Form>
        </>
      )}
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
