import { useEffect, useState } from 'react';
import { Check, DoorOpen, Droplets, Flame, Lightbulb, Phone, Plus, Refrigerator, X, type LucideIcon } from 'lucide-react';
import { LIVE, addNote, addPhotos, addRepair, answerFixed, cancelRequest, newId, useSession } from '@/data/store';
import { SignOut } from './People';
import { KeepOnPhone } from '@/ui/KeepOnPhone';
import type { Data, Manager, Photo, Repair } from '@/data/types';
import { relative, showDay, today } from '@/lib/dates';
import { byLabel, floors, unitName } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, Field, Form } from '@/ui/bits';
import { KindIcon } from '@/ui/kind';
import { Logo } from '@/ui/Logo';
import { OpenHere } from '@/ui/OpenHere';
import { toast } from '@/ui/toast';
import { forget, useKept } from '@/ui/useKept';
import { PhotoInput, Photos } from '@/ui/Photos';
import './manager.css';

/** Most managers have one building. Naming it on every line would only be noise. */
const placeOf = (data: Data, manager: Manager, buildingId: string, unitId: string | null) =>
  manager.buildingIds.length === 1 ? unitName(data, unitId) : `${data.buildings.find((b) => b.id === buildingId)?.name}, ${unitName(data, unitId)}`;

/** What a manager needs to know, in their words rather than the office's. */
function progress(r: Repair): [string, string] {
  if (r.status === 'done') return ['done', 'Done'];
  if (r.status === 'review') return r.managerSays ? ['open', 'Office is checking'] : ['review', 'Is it fixed?'];
  if (r.status === 'new' && r.sentBack) return ['urgent', 'Still open'];
  if (r.scheduledOn) return ['open', `Visit ${showDay(r.scheduledOn, false)}`];
  if (r.status === 'scheduled') return ['open', 'Passed to a worker'];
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
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span>{manager.name}{LIVE && <SignOut />}</span></header>
      {repair ? <Request key={repair.id} data={data} manager={manager} repair={repair} sent={route.endsWith('-sent')} />
        : page === 'report' ? <Report data={data} manager={manager} asked={Number(id) || 1} />
        : <Requests data={data} repairs={repairs} manager={manager} />}
    </>
  );
}

function Requests({ data, repairs, manager }: { data: Data; repairs: Repair[]; manager: Manager }) {
  const [draft, setDraft] = useKept(draftKeys(manager.id)[0], blank);
  const unsent = draft.building !== '';
  const { saving } = useSession();
  const [older, setOlder] = useState(false);
  const newest = (a: Repair, b: Repair) => b.reportedOn.localeCompare(a.reportedOn) || b.number - a.number;
  const asked = (r: Repair) => r.status === 'review' && !r.managerSays;
  const waiting = repairs.filter(asked).sort(newest);
  const open = repairs.filter((r) => r.status !== 'done' && !asked(r)).sort(newest);
  const done = repairs.filter((r) => r.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const list = (items: Repair[]) => (
    <ul className="rows">
      {items.map((r) => (
        <li key={r.id}>
          <a href={`#repair-${r.id}`}>
            <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
            <span className="grow"><b>{r.title}</b><small>{placeOf(data, manager, r.buildingId, r.unitId)}</small></span>
            <Progress repair={r} />
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <main className="phone">
      <section className="hello">
        <h1>Hi {manager.name.split(' ')[0]}</h1>
        {unsent && saving ? (
          <p role="status">Sending your report{draft.title && `: ${draft.title}`}. Keep this page open until it is done.</p>
        ) : unsent ? (
          <>
            <p>You did not finish your last report{draft.title && `: ${draft.title}`}.</p>
            <a className="button orange big" href={`#report-${draft.title ? 3 : 2}`}>Finish and send it</a>
            <button onClick={() => { forget(...draftKeys(manager.id)); setDraft(blank); }}>Delete it</button>
          </>
        ) : (
          <>
            <p>Something broken? Send it with photos and the office takes it from there.</p>
            <a className="button orange big" href="#report"><Plus /> Report a problem</a>
          </>
        )}
      </section>
      {waiting.length > 0 && <h2>Is it fixed?</h2>}
      {waiting.map((r) => (
        <div key={r.id} className="card next ask">
          <a href={`#repair-${r.id}`}><b>{r.title}</b><small>{placeOf(data, manager, r.buildingId, r.unitId)}</small></a>
          {r.workDone && <p>{r.workDone}</p>}
          <YesNo repair={r} />
        </div>
      ))}
      {(open.length > 0 || !waiting.length) && <h2>Your requests</h2>}
      {open.length ? list(open) : !waiting.length && <p className="empty">Nothing is open right now.</p>}
      {done.length > 0 && <><h2>Done</h2>{list(older ? done : done.slice(0, 3))}</>}
      {done.length > 3 && <button className="quiet" onClick={() => setOlder(!older)}>{older ? 'Show fewer' : `Show all ${done.length}`}</button>}
      <KeepOnPhone />
    </main>
  );
}

/** A message can wait on a screen that nobody looks at. A call can't. */
function CallNow({ data }: { data: Data }) {
  return (
    <div className="note back-note call-now">
      <p><b>Fire, a gas smell or someone in danger? Get out and call 911 first.</b></p>
      {data.urgentPhone && <a className="button" href={`tel:${data.urgentPhone}`}><Phone /> Can’t wait? Call {data.urgentPhone}</a>}
    </div>
  );
}

const problems: [string, LucideIcon][] = [
  ['Leak', Droplets], ['No heat', Flame], ['No power', Lightbulb], ['Clogged drain', Droplets], ['Door or lock', DoorOpen], ['Appliance broken', Refrigerator],
];

/** An unsent report stays on the phone, so a locked screen or a closed page loses nothing. */
interface Draft { /** Picked when it is first sent, and kept, so sending again never makes a second report. */ id?: string; building: string; unit: string | null; title: string; details: string; urgent: boolean }
const blank: Draft = { building: '', unit: null, title: '', details: '', urgent: false };
const noPhotos: Photo[] = [];
/** From this many apartments on, typing the number beats scrolling. */
const MANY = 24;
const draftKeys = (managerId: string) => [`statewide-draft-${managerId}`, `statewide-draft-${managerId}-photos`];

/** Three short steps, so each phone screen asks one thing. Each has its own address, so Back goes one step back. */
function Report({ data, manager, asked }: { data: Data; manager: Manager; asked: number }) {
  const mine = data.buildings.filter((b) => manager.buildingIds.includes(b.id));
  const [textKey, photosKey] = draftKeys(manager.id);
  const [draft, setDraft] = useKept(textKey, blank);
  const [photos, setPhotos, photosKept] = useKept(photosKey, noPhotos);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState('');
  /** Pressed Send without a photo once. The second press sends it. Urgent reports go at the first press. */
  const [bare, setBare] = useState(false);
  const { saving } = useSession();
  // Back from a report that was just sent would show an empty one, as if nothing had been sent.
  useEffect(() => {
    if (asked > 1 && !draft.building) location.replace('#home');
    // Only on arriving here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { unit, title, details, urgent } = draft;
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const b = mine.find((x) => x.id === draft.building) ?? mine[0];
  // A building that is no longer theirs is asked for again, or the report would go to another one.
  const placed = mine.some((x) => x.id === draft.building);
  const step = asked === 3 && title.trim() && placed ? 3 : asked >= 2 && placed ? 2 : 1;
  if (!b) return <main className="phone"><p className="empty">No building is assigned to you yet. Ask the office to add one.</p></main>;

  const pick = (id: string | null) => { change({ building: b.id, unit: id }); go('report-2'); };
  const units = data.units.filter((u) => u.buildingId === b.id);
  const where = placeOf(data, manager, b.id, unit);
  const wanted = find.trim().toLowerCase();
  const found = wanted ? [...units].sort(byLabel).filter((u) => u.label.toLowerCase().includes(wanted)) : [];
  const exact = found.find((u) => u.label.toLowerCase() === wanted) ?? (found.length === 1 ? found[0] : undefined);
  const rows = wanted ? [found] : floors(units) ?? [[...units].sort(byLabel)];
  const send = async () => {
    if (!photos.length && !bare && !urgent) return setBare(true);
    setFailed(false);
    // In the sample, the kept copy makes room first. It comes back if sending fails.
    if (!LIVE) forget(photosKey);
    const own = draft.id ?? newId();
    change({ id: own });
    const id = await addRepair({
      id: own, buildingId: b.id, unitId: unit, title: title.trim(), details: details.trim(), urgent, status: 'new', worker: '',
      scheduledOn: null, reportedOn: today(), doneOn: null, workDone: '', cost: null, reportedBy: manager.name, photos,
    });
    if (!id) {
      setPhotos([...photos]);
      setFailed(true);
      return;
    }
    forget(textKey, photosKey);
    setDraft(blank);
    // Sending can take long on a bad connection. Leave people alone who went elsewhere meanwhile.
    if (location.hash === '#report-3') location.replace(`#repair-${id}-sent`);
  };

  return (
    <main className="phone">
      <Back href={step === 1 ? 'home' : step === 2 ? 'report' : 'report-2'}>{step === 1 ? 'Your requests' : 'Back'}</Back>
      <p className="progress" role="img" aria-label={`Step ${step} of 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</p>

      {step === 1 && (
        <>
          <h1>Where is it?</h1>
          {mine.length > 6 && <Field label="Building" value={b.id} onChange={(id) => { setFind(''); change({ building: id, unit: null }); }} options={mine.map((x) => ({ value: x.id, label: x.name }))} />}
          {mine.length > 1 && mine.length <= 6 && (
            <div className="chips" role="group" aria-label="Building">
              {mine.map((x) => <button key={x.id} type="button" aria-pressed={b.id === x.id} onClick={() => { setFind(''); change({ building: x.id, unit: null }); }}>{x.name}</button>)}
            </div>
          )}
          {units.length > MANY && (
            <form className="find-unit" onSubmit={(e) => { e.preventDefault(); if (exact) pick(exact.id); }}>
              <input type="search" enterKeyHint="go" autoComplete="off" placeholder="Type the apartment number" aria-label="Apartment number" value={find} onChange={(e) => setFind(e.target.value)} />
            </form>
          )}
          <div className={`pick paint-${b.color % 5}`} role="group" aria-label="Apartment">
            {!wanted && <div><button type="button" className="shared" onClick={() => pick(null)}>Whole building or shared area</button></div>}
            {wanted && !found.length && <p role="status">No apartment matches “{find.trim()}”.</p>}
            {rows.map((row, i) => (
              <div key={i} className={rows.length === 1 ? 'flow' : ''}>{row.map((u) => <button key={u.id} type="button" aria-label={`Apartment ${u.label}`} aria-pressed={unit === u.id} onClick={() => pick(u.id)}>{u.label}</button>)}</div>
            ))}
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1>What is wrong?</h1>
          <p className="facts">{where}</p>
          <OpenHere data={data} buildingId={b.id} unitId={unit} />
          <div className="problems" role="group" aria-label="Common problems">
            {problems.map(([name, Icon]) => <button key={name} type="button" aria-pressed={title === name} onClick={() => change({ title: name })}><Icon />{name}</button>)}
          </div>
          <Form submit="Next" onSubmit={() => go('report-3')}>
            <Field label="Or say it in a few words" required maxLength={80} value={title} onChange={(v) => change({ title: v })} />
            <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => change({ urgent: e.target.checked })} /> Urgent, needs someone today</label>
            {urgent && <CallNow data={data} />}
          </Form>
        </>
      )}

      {step === 3 && (
        <>
          <h1>Add photos</h1>
          <p className="facts">{urgent && <span className="tag urgent">Urgent</span>} {title}. {where}</p>
          <Form submit={bare && !photos.length ? 'Send without photos' : 'Send to the office'} onSubmit={send} busy={busy ? 'Adding photos…' : saving ? 'Sending…' : ''}>
            <PhotoInput photos={photos} onChange={setPhotos} onBusy={setBusy} />
            {!photosKept && <p className="bad">There is no room to keep these photos. Send the report before you close this page.</p>}
            <Field label="Your report" rows={4} value={details} onChange={(v) => change({ details: v })} hint="When it started, how bad it is, when someone can come in. If another apartment has it too, write that here." />
            {bare && !photos.length && <p role="alert" className="note back-note">There is no photo yet. One photo helps the worker bring the right parts.</p>}
            {failed && <p role="alert" className="bad">Not everything was sent. Your report is still here. Try again, or remove a photo. It will not be sent twice.</p>}
          </Form>
        </>
      )}
    </main>
  );
}

/** No leads to the page of the repair, which asks what is still wrong. */
function YesNo({ repair: r }: { repair: Repair }) {
  return (
    <div className="acts even" role="group" aria-label={`Is it fixed? ${r.title}`}>
      <button className="primary big" onClick={() => { answerFixed(r.id, 'yes'); toast('Thank you', () => answerFixed(r.id, '')); }}><Check /> Yes</button>
      <button className="big" onClick={() => { answerFixed(r.id, 'no'); go(`repair-${r.id}`); }}><X /> No</button>
    </div>
  );
}

/** The manager's own answer saves the office a call. */
function IsItFixed({ repair: r }: { repair: Repair }) {
  if (r.managerSays) {
    return (
      <p className="note">{r.managerSays === 'yes' ? 'You said it is fixed. The office will close it.' : 'You said it is not fixed. Tell the office below what is still wrong.'}
        {' '}<button className="link" onClick={() => answerFixed(r.id, '')}>Change my answer</button></p>
    );
  }
  return (
    <div className="card next">
      <h2>Is it fixed?</h2>
      <YesNo repair={r} />
    </div>
  );
}

function Request({ data, manager, repair: r, sent }: { data: Data; manager: Manager; repair: Repair; sent: boolean }) {
  const [sure, setSure] = useState(false);
  const noteKey = `statewide-note-${r.id}`;
  const [note, setNote] = useKept(noteKey, '');
  const open = r.status === 'new' || r.status === 'scheduled';
  const unfixed = r.status === 'review' && r.managerSays === 'no';
  /** Only their own, and only until the office passes it on. The server checks this too. */
  const mayCancel = r.status === 'new' && !r.sentBack && !r.earlier?.length && r.reportedBy === manager.name;
  const again = () => {
    try {
      if (localStorage.getItem(draftKeys(manager.id)[0])) {
        toast('Finish or delete your last report first');
        return go('home');
      }
      forget(draftKeys(manager.id)[1]);
      localStorage.setItem(draftKeys(manager.id)[0], JSON.stringify({ ...blank, building: r.buildingId, unit: r.unitId, title: r.title, details: `It broke again. It was fixed ${showDay(r.doneOn!)}.` }));
    } catch {
      // Without storage they pick the place themselves.
    }
    go('report-3');
  };
  return (
    <main className="phone">
      <Back href="home">Your requests</Back>
      {sent && r.status === 'new' && !r.sentBack && !r.urgent && <p className="note"><b>The office has your request.</b> You can follow it here.</p>}
      {r.urgent && r.status === 'new' && !r.sentBack && (r.seenBy ? <p className="note"><b>{r.seenBy} is on it.</b></p> : <><p className="note"><b>Sent to the office.</b> Nobody there has answered yet. You will see here who takes it.</p><CallNow data={data} /></>)}
      <h1>{r.title}</h1>
      <p className="facts"><Progress repair={r} />{r.urgent && r.status !== 'done' && <> <span className="tag urgent">Urgent</span></>} {placeOf(data, manager, r.buildingId, r.unitId)}. Sent {relative(r.reportedOn)}.</p>
      {r.status === 'review' && <IsItFixed repair={r} />}
      {open && r.sentBack && <p className="note back-note"><b>Still open</b><br />{r.sentBack}</p>}
      {!open && r.workDone && <div className="card"><b>What was done</b><p>{r.workDone}</p></div>}
      {r.details && <p className="report">{r.details}</p>}
      <Photos photos={r.photos} />
      {r.worker && r.status !== 'done' && <p className="report">Worker: {r.worker}</p>}

      {(open || unfixed || r.notes.length > 0) && <h2>Notes</h2>}
      {r.notes.length > 0 && <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}{n.by && <small>{n.by}</small>}</span></div></li>)}</ul>}
      {(open || unfixed) && (
        <>
          <Form submit="Add note" onSubmit={async () => { if (note.trim() && await addNote(r.id, note.trim())) setNote(''); }}>
            <Field label={unfixed ? 'What is still wrong?' : 'Tell the office something new'} required value={note} onChange={setNote} />
          </Form>
          <PhotoInput photos={[]} onChange={async (p) => { if (await addPhotos(r.id, p)) toast('Photos sent to the office'); }} />
        </>
      )}
      {r.status === 'done' && <p className="end"><button onClick={again}>It broke again</button></p>}
      {mayCancel && (
        <p className="end">{sure ? (
          <span className="sure">Take this request back?
            <button className="danger" onClick={() => void cancelRequest(r.id).then((gone) => { if (gone) { go('home'); toast('Cancelled'); } else setSure(false); })}>Cancel it</button>
            <button className="quiet" onClick={() => setSure(false)}>Keep it</button>
          </span>
        ) : <button className="quiet" onClick={() => setSure(true)}>Sent by mistake? Cancel it</button>}</p>
      )}
    </main>
  );
}
