import { useEffect, useState } from 'react';
import { Check, DoorOpen, Droplets, Flame, Lightbulb, Plus, Refrigerator, type LucideIcon } from 'lucide-react';
import { LIVE, addNote, addPhotos, addRepair, sendForReview, useSession } from '@/data/store';
import { SignOut } from './People';
import type { Data, Manager, Photo, Repair } from '@/data/types';
import { relative, showDay, today } from '@/lib/dates';
import { byLabel, floors, unitName } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, Field, Form } from '@/ui/bits';
import { KindIcon } from '@/ui/kind';
import { Logo } from '@/ui/Logo';
import { toast } from '@/ui/toast';
import { forget, useKept } from '@/ui/useKept';
import { PhotoInput, Photos } from '@/ui/Photos';

/** What a manager needs to know, in their words rather than the office's. */
function progress(r: Repair): [string, string] {
  if (r.status === 'done') return ['done', 'Done'];
  if (r.status === 'review') return ['review', 'Office is checking'];
  if (r.status === 'new' && r.sentBack) return ['urgent', 'Needs more work'];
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
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span>{manager.name}{LIVE && <SignOut />}</span></header>
      {repair ? <Request key={repair.id} data={data} repair={repair} sent={route.endsWith('-sent')} />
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
  const open = repairs.filter((r) => r.status !== 'done').sort((a, b) => Number(b.sentBack !== '') - Number(a.sentBack !== '') || newest(a, b));
  const done = repairs.filter((r) => r.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const list = (items: Repair[]) => (
    <ul className="rows">
      {items.map((r) => (
        <li key={r.id}>
          <a href={`#repair-${r.id}`}>
            <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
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
interface Draft { building: string; unit: string | null; title: string; details: string; urgent: boolean }
const blank: Draft = { building: '', unit: null, title: '', details: '', urgent: false };
const noPhotos: Photo[] = [];
const draftKeys = (managerId: string) => [`statewide-draft-${managerId}`, `statewide-draft-${managerId}-photos`];

/** Three short steps, so each phone screen asks one thing. Each has its own address, so Back goes one step back. */
function Report({ data, manager, asked }: { data: Data; manager: Manager; asked: number }) {
  const mine = data.buildings.filter((b) => manager.buildingIds.includes(b.id));
  const [textKey, photosKey] = draftKeys(manager.id);
  const [draft, setDraft] = useKept(textKey, blank);
  const [photos, setPhotos, photosKept] = useKept(photosKey, noPhotos);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { saving } = useSession();
  const { unit, title, details, urgent } = draft;
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const b = mine.find((x) => x.id === draft.building) ?? mine[0];
  const step = asked === 3 && title.trim() ? 3 : asked >= 2 && draft.building ? 2 : 1;
  if (!b) return <main className="phone"><p className="empty">No building is assigned to you yet. Ask the office to add one.</p></main>;

  const pick = (id: string | null) => { change({ building: b.id, unit: id }); go('report-2'); };
  const units = data.units.filter((u) => u.buildingId === b.id);
  const where = `${b.name}, ${unitName(data, unit)}`;
  const send = async () => {
    setFailed(false);
    // In the sample, the kept copy makes room first. It comes back if sending fails.
    if (!LIVE) forget(photosKey);
    const id = await addRepair({
      buildingId: b.id, unitId: unit, title: title.trim(), details: details.trim(), urgent, status: 'new', worker: '',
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
          {mine.length > 6 && <Field label="Building" value={b.id} onChange={(id) => change({ building: id, unit: null })} options={mine.map((x) => ({ value: x.id, label: x.name }))} />}
          {mine.length > 1 && mine.length <= 6 && (
            <div className="chips" role="group" aria-label="Building">
              {mine.map((x) => <button key={x.id} type="button" aria-pressed={b.id === x.id} onClick={() => change({ building: x.id, unit: null })}>{x.name}</button>)}
            </div>
          )}
          <div className={`pick paint-${b.color % 5}`} role="group" aria-label="Apartment">
            {(floors(units) ?? [[...units].sort(byLabel)]).map((row, i, rows) => (
              <div key={i} className={rows.length === 1 ? 'flow' : ''}>{row.map((u) => <button key={u.id} type="button" aria-label={`Apartment ${u.label}`} aria-pressed={unit === u.id} onClick={() => pick(u.id)}>{u.label}</button>)}</div>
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
            {problems.map(([name, Icon]) => <button key={name} type="button" aria-pressed={title === name} onClick={() => change({ title: name })}><Icon />{name}</button>)}
          </div>
          <Form submit="Next" onSubmit={() => go('report-3')}>
            <Field label="Or say it in a few words" required maxLength={80} value={title} onChange={(v) => change({ title: v })} />
            <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => change({ urgent: e.target.checked })} /> Urgent, needs someone today</label>
          </Form>
        </>
      )}

      {step === 3 && (
        <>
          <h1>Add photos</h1>
          <p className="facts">{urgent && <span className="tag urgent">Urgent</span>} {title}. {where}</p>
          <Form submit="Send to the office" onSubmit={send} busy={busy ? 'Adding photos…' : saving ? 'Sending…' : ''}>
            <PhotoInput photos={photos} onChange={setPhotos} onBusy={setBusy} />
            {!photosKept && <p className="bad">There is no room to keep these photos. Send the report before you close this page.</p>}
            <Field label="Your report" rows={4} value={details} onChange={(v) => change({ details: v })} hint="When it started, how bad it is, when someone can come in." />
            {failed && <p role="alert" className="bad">Not sent. Your report is still here. Try again, or remove a photo.</p>}
          </Form>
        </>
      )}
    </main>
  );
}

function Request({ data, repair: r, sent }: { data: Data; repair: Repair; sent: boolean }) {
  const keys = [`statewide-finish-${r.id}`, `statewide-finish-${r.id}-photos`, `statewide-note-${r.id}`];
  const [workDone, setWorkDone] = useKept(keys[0], '');
  const [photos, setPhotos] = useKept(keys[1], noPhotos);
  const [note, setNote] = useKept(keys[2], '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [finishing, setFinishing] = useState(workDone !== '' || photos.length > 0);
  const open = r.status === 'new' || r.status === 'scheduled';
  return (
    <main className="phone">
      <Back href="home">Your requests</Back>
      {sent && r.status === 'new' && !r.sentBack && <p className="note"><b>The office has your request.</b> You can follow it here.</p>}
      <h1>{r.title}</h1>
      <p className="facts"><Progress repair={r} />{r.urgent && r.status !== 'done' && <> <span className="tag urgent">Urgent</span></>} {data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. Sent {relative(r.reportedOn)}.</p>
      {open && r.sentBack && <p className="note back-note"><b>The office sent this back</b><br />{r.sentBack}</p>}
      {r.details && <p className="report">{r.details}</p>}
      <Photos photos={r.photos} />
      {r.worker && r.status !== 'done' && <p className="report">Worker: {r.worker}</p>}
      {!open && r.workDone && <div className="card"><b>What was done</b><p>{r.workDone}</p></div>}

      {open && !finishing && <button className="big" onClick={() => setFinishing(true)}><Check /> The work is finished</button>}
      {open && finishing && (
        <div className="card">
          <h2>The work is finished</h2>
          <Form submit="Send for the office to OK" aside={<button type="button" className="quiet" onClick={() => setFinishing(false)}>Cancel</button>}
            busy={busy ? 'Adding photos…' : ''}
            onSubmit={async () => {
              setFailed(false);
              if (!LIVE) forget(keys[1]);
              if (await sendForReview(r.id, workDone.trim(), photos)) {
                setWorkDone('');
                setPhotos(noPhotos);
                setFinishing(false);
              } else {
                setPhotos([...photos]);
                setFailed(true);
              }
            }}>
            <Field label="What was done?" rows={3} required value={workDone} onChange={setWorkDone} autoFocus />
            <PhotoInput after label="Add photos of the finished work" photos={photos} onChange={setPhotos} onBusy={setBusy} />
            {failed && <p role="alert" className="bad">Not sent. What you wrote is still here. Try again, or remove a photo.</p>}
          </Form>
        </div>
      )}

      {((open && !finishing) || r.notes.length > 0) && <h2>Notes</h2>}
      {r.notes.length > 0 && <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}{n.by && <small>{n.by}</small>}</span></div></li>)}</ul>}
      {open && !finishing && (
        <>
          <Form submit="Add note" onSubmit={() => { if (note.trim()) addNote(r.id, note.trim()); setNote(''); }}>
            <Field label="Tell the office something new" required value={note} onChange={setNote} />
          </Form>
          <PhotoInput photos={[]} onChange={async (p) => { if (await addPhotos(r.id, p)) toast('Photos sent to the office'); }} />
        </>
      )}
    </main>
  );
}
