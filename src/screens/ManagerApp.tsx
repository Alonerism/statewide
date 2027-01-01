import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
import { LIVE, addNote, addPhotos, addRepair, answerFixed, cancelRequest, newId, useSession } from '@/data/store';
import { SignOut } from './People';
import { KeepOnPhone } from '@/ui/KeepOnPhone';
import type { Data, Manager, Photo, Repair, RepairType } from '@/data/types';
import { today } from '@/lib/dates';
import { PROBLEMS, isListed, noteShown } from '@/lib/problems';
import { t } from '@/lib/language';
import { codeName, byLabel, floors } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, Field, Form } from '@/ui/bits';
import { KindIcon } from '@/ui/kind';
import { Logo } from '@/ui/Logo';
import { OpenHere } from '@/ui/OpenHere';
import { toast } from '@/ui/toast';
import { forget, useKept } from '@/ui/useKept';
import { PhotoInput, Photos } from '@/ui/Photos';
import { Speech, languages, useLanguage } from '@/ui/words';
import { ManagerSpeech, managerLanguages, placeName, showProblem, useManagerWords, type ManagerWords } from '@/ui/managerWords';
import './manager.css';

/** Most managers have one building. Naming it on every line would only be noise. */
const placeOf = (w: ManagerWords, data: Data, manager: Manager, buildingId: string, unitId: string | null) =>
  manager.buildingIds.length === 1 ? placeName(w, data, unitId) : `${codeName(data.buildings.find((b) => b.id === buildingId))}, ${placeName(w, data, unitId)}`;

/** What a manager needs to know, in their words rather than the office's. */
function progress(w: ManagerWords, r: Repair): [string, string] {
  if (r.status === 'done') return ['done', w.done];
  if (r.status === 'review') return r.managerSays ? ['open', w.checking] : ['review', w.isFixed];
  if (r.status === 'new' && r.sentBack) return ['urgent', w.stillOpen];
  if (r.scheduledOn) return ['open', w.visit(r.scheduledOn)];
  if (r.status === 'scheduled') return ['open', w.passed];
  return ['sent', w.sent];
}

const Progress = ({ repair }: { repair: Repair }) => {
  const [kind, text] = progress(useManagerWords(), repair);
  return <span className={`tag ${kind}`}>{text}</span>;
};

/** Everything a building manager sees: their own buildings, one button, and their requests. */
export function ManagerApp({ data, manager, route }: { data: Data; manager: Manager; route: string }) {
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  const repairs = data.repairs.filter((r) => manager.buildingIds.includes(r.buildingId));
  const [page, id] = route.split('-');
  const [language, setLanguage] = useLanguage();
  const w = managerLanguages[language];
  const repair = page === 'repair' ? repairs.find((r) => r.id === id) : undefined;
  return (
    <Speech.Provider value={languages[language]}><ManagerSpeech.Provider value={w}>
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span><span className="words"><button className="quiet" lang={language === 'es' ? 'en' : 'es'} onClick={() => setLanguage(language === 'es' ? 'en' : 'es')}>{w.switchTo}</button></span>{LIVE && <SignOut out={w.signOut} busy={w.saving} />}</span></header>
      {repair ? <Request key={repair.id} data={data} manager={manager} repair={repair} sent={route.endsWith('-sent')} />
        : page === 'report' ? <Report data={data} manager={manager} asked={Number(id) || 1} />
        : <Requests data={data} repairs={repairs} manager={manager} />}
    </ManagerSpeech.Provider></Speech.Provider>
  );
}

function Requests({ data, repairs, manager }: { data: Data; repairs: Repair[]; manager: Manager }) {
  const w = useManagerWords();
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
            <span className="grow"><b>{showProblem(w, r.title)}</b><small>{placeOf(w, data, manager, r.buildingId, r.unitId)}</small></span>
            <Progress repair={r} />
          </a>
        </li>
      ))}
    </ul>
  );
  return (
    <main className="phone">
      <section className="hello">
        <h1>{w.hi} {manager.name.split(' ')[0]}</h1>
        {unsent && saving ? (
          <p role="status">{w.sendingReport(showProblem(w, draft.title))}</p>
        ) : unsent ? (
          <>
            <p>{w.unfinished(showProblem(w, draft.title))}</p>
            <a className="button orange big" href={`#report-${draft.title ? 3 : 2}`}>{w.finish}</a>
            <button onClick={() => { forget(...draftKeys(manager.id)); setDraft(blank); }}>{w.remove}</button>
          </>
        ) : (
          <>
            <p>{w.intro}</p>
            <a className="button orange big" href="#report"><Plus /> {w.report}</a>
          </>
        )}
      </section>
      {waiting.length > 0 && <h2>{w.isFixed}</h2>}
      {waiting.map((r) => (
        <div key={r.id} className="card next ask">
          <a href={`#repair-${r.id}`}><b>{showProblem(w, r.title)}</b><small>{placeOf(w, data, manager, r.buildingId, r.unitId)}</small></a>
          {r.workDone && <p>{r.workDone}</p>}
          <YesNo repair={r} />
        </div>
      ))}
      {(open.length > 0 || !waiting.length) && <h2>{w.yours}</h2>}
      {open.length ? list(open) : !waiting.length && <p className="empty">{w.nothing}</p>}
      {done.length > 0 && <><h2>{w.doneList}</h2>{list(older ? done : done.slice(0, 3))}</>}
      {done.length > 3 && <button className="quiet" onClick={() => setOlder(!older)}>{older ? w.fewer : w.all(done.length)}</button>}
      <KeepOnPhone />
    </main>
  );
}

/** Picking this asks for their own words. */
const OTHER = 'other';

/** Boxes instead of a long list: first what it is about, then the problem itself. What was picked shrinks to one line. */
function ProblemPicker({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  const w = useManagerWords();
  const [group, setGroup] = useState<RepairType | ''>('');
  const at = PROBLEMS.find((g) => g.type === group);
  if (value) {
    return (
      <div className="problem-picked">
        {value === OTHER ? <span className="kind" aria-hidden><Pencil /></span> : <KindIcon title={value} />}
        <b>{value === OTHER ? w.other : showProblem(w, value)}</b>
        <button type="button" onClick={() => onPick('')}>{w.change}</button>
      </div>
    );
  }
  if (at) {
    return (
      <div role="group" aria-label={w.group(at)}>
        <div className="problem-at"><KindIcon title="" type={at.type} /><h2>{w.group(at)}</h2><button type="button" className="quiet" onClick={() => setGroup('')}>{w.allKinds}</button></div>
        <div className="problem-boxes">
          {at.list.map(([name]) => <button key={name} type="button" onClick={() => onPick(name)}>{showProblem(w, name)}</button>)}
          <button type="button" className="own" onClick={() => onPick(OTHER)}>{w.other}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="problem-boxes by-kind" role="group" aria-label={w.problem}>
      {PROBLEMS.map((g) => (
        <button key={g.type} type="button" onClick={() => setGroup(g.type)}>
          <KindIcon title="" type={g.type} /><b>{w.group(g)}</b><small>{g.list.slice(0, 2).map(([name]) => showProblem(w, name)).join(', ')}</small>
        </button>
      ))}
      <button type="button" onClick={() => onPick(OTHER)}><span className="kind" aria-hidden><Pencil /></span><b>{w.other}</b><small>{w.otherMore}</small></button>
    </div>
  );
}

/** An unsent report stays on the phone, so a locked screen or a closed page loses nothing. */
interface Draft { /** Picked when it is first sent, and kept, so sending again never makes a second report. */ id?: string; building: string; unit: string | null; title: string; /** Picked Other, so the title is in their own words. */ other?: boolean; details: string; urgent: boolean }
const blank: Draft = { building: '', unit: null, title: '', details: '', urgent: false };
const noPhotos: Photo[] = [];
/** From this many apartments on, typing the number beats scrolling. */
const MANY = 24;
const draftKeys = (managerId: string) => [`statewide-draft-${managerId}`, `statewide-draft-${managerId}-photos`];

/** Three short steps, so each phone screen asks one thing. Each has its own address, so Back goes one step back. */
function Report({ data, manager, asked }: { data: Data; manager: Manager; asked: number }) {
  const w = useManagerWords();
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
  // A report that broke again can have the office's own title, which is not on the list.
  const other = draft.other ?? (title !== '' && !isListed(title));
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const b = mine.find((x) => x.id === draft.building) ?? mine[0];
  // A building that is no longer theirs is asked for again, or the report would go to another one.
  const placed = mine.some((x) => x.id === draft.building);
  const step = asked === 3 && title.trim() && placed ? 3 : asked >= 2 && placed ? 2 : 1;
  if (!b) return <main className="phone"><p className="empty">{w.noBuilding}</p></main>;

  const pick = (id: string | null) => { change({ building: b.id, unit: id }); go('report-2'); };
  const units = data.units.filter((u) => u.buildingId === b.id);
  const where = placeOf(w, data, manager, b.id, unit);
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
      <Back href={step === 1 ? 'home' : step === 2 ? 'report' : 'report-2'}>{step === 1 ? w.yours : w.back}</Back>
      <p className="progress" role="img" aria-label={w.step(step)}>{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</p>

      {step === 1 && (
        <>
          <h1>{w.where}</h1>
          {mine.length > 6 && <Field label={w.building} value={b.id} onChange={(id) => { setFind(''); change({ building: id, unit: null }); }} options={mine.map((x) => ({ value: x.id, label: codeName(x) }))} />}
          {mine.length > 1 && mine.length <= 6 && (
            <div className="chips" role="group" aria-label={w.building}>
              {mine.map((x) => <button key={x.id} type="button" aria-pressed={b.id === x.id} onClick={() => { setFind(''); change({ building: x.id, unit: null }); }}>{codeName(x)}</button>)}
            </div>
          )}
          {units.length > MANY && (
            <form className="find-unit" onSubmit={(e) => { e.preventDefault(); if (exact) pick(exact.id); }}>
              <input type="search" enterKeyHint="go" autoComplete="off" placeholder={w.find} aria-label={w.find} value={find} onChange={(e) => setFind(e.target.value)} />
            </form>
          )}
          <div className={`pick paint-${b.color % 5}`} role="group" aria-label={w.apartment}>
            {!wanted && <div><button type="button" className="shared" onClick={() => pick(null)}>{w.shared}</button></div>}
            {wanted && !found.length && <p role="status">{w.noMatch(find.trim())}</p>}
            {rows.map((row, i) => (
              <div key={i} className={rows.length === 1 ? 'flow' : ''}>{row.map((u) => <button key={u.id} type="button" aria-label={`${w.apartment} ${u.label}`} aria-pressed={unit === u.id} onClick={() => pick(u.id)}>{u.label}</button>)}</div>
            ))}
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1>{w.what}</h1>
          <p className="facts">{where}</p>
          <OpenHere data={data} buildingId={b.id} unitId={unit} />
          <ProblemPicker value={other ? OTHER : title} onPick={(v) => { change(v === OTHER ? { title: '', other: true } : { title: v, other: false }); scrollTo(0, 0); }} />
          {(other || title) && (
            <Form submit={w.next} onSubmit={() => go('report-3')}>
              {other && <Field label={w.words} required maxLength={80} value={title} onChange={(v) => change({ title: v, other: true })} autoFocus={!title} />}
              <Field label={w.notes} rows={5} value={details} onChange={(v) => change({ details: v })} hint={w.hint} />
              <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => change({ urgent: e.target.checked })} /> {w.isUrgent}</label>
            </Form>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <h1>{w.addPhotos}</h1>
          <p className="facts">{urgent && <span className="tag urgent">{w.urgent}</span>} {showProblem(w, title)}. {where}</p>
          <Form submit={bare && !photos.length ? w.sendBare : w.send} onSubmit={send} busy={busy ? w.adding : saving ? w.sending : ''}>
            <PhotoInput label={w.addPhotos} more={w.morePhotos} photos={photos} onChange={setPhotos} onBusy={setBusy} />
            {!photosKept && <p className="bad">{w.noRoom}</p>}
            {bare && !photos.length && <p role="alert" className="note back-note">{w.bare}</p>}
            {failed && <p role="alert" className="bad">{w.failed}</p>}
          </Form>
        </>
      )}
    </main>
  );
}

/** No leads to the page of the repair, which asks what is still wrong. */
function YesNo({ repair: r }: { repair: Repair }) {
  const w = useManagerWords();
  return (
    <div className="acts even" role="group" aria-label={`${w.isFixed} ${showProblem(w, r.title)}`}>
      <button className="primary big" onClick={() => { answerFixed(r.id, 'yes'); toast(w.thanks, () => answerFixed(r.id, '')); }}><Check /> {w.yes}</button>
      <button className="big" onClick={() => { answerFixed(r.id, 'no'); go(`repair-${r.id}`); }}><X /> {w.no}</button>
    </div>
  );
}

/** The manager's own answer saves the office a call. */
function IsItFixed({ repair: r }: { repair: Repair }) {
  const w = useManagerWords();
  if (r.managerSays) {
    return (
      <p className="note">{r.managerSays === 'yes' ? w.saidYes : w.saidNo}
        {' '}<button className="link" onClick={() => answerFixed(r.id, '')}>{w.changeAnswer}</button></p>
    );
  }
  return (
    <div className="card next">
      <h2>{w.isFixed}</h2>
      <YesNo repair={r} />
    </div>
  );
}

function Request({ data, manager, repair: r, sent }: { data: Data; manager: Manager; repair: Repair; sent: boolean }) {
  const w = useManagerWords();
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
        toast(w.finishFirst);
        return go('home');
      }
      forget(draftKeys(manager.id)[1]);
      localStorage.setItem(draftKeys(manager.id)[0], JSON.stringify({ ...blank, building: r.buildingId, unit: r.unitId, title: r.title, details: w.brokeAgain(r.doneOn!) }));
    } catch {
      // Without storage they pick the place themselves.
    }
    go('report-3');
  };
  return (
    <main className="phone">
      <Back href="home">{w.yours}</Back>
      {sent && r.status === 'new' && !r.sentBack && !r.urgent && <p className="note"><b>{w.has}</b> {w.follow}</p>}
      {r.urgent && r.status === 'new' && !r.sentBack && (r.seenBy ? <p className="note"><b>{w.onIt(r.seenBy)}</b></p> : <p className="note"><b>{w.sentDot}</b> {w.nobody}</p>)}
      <h1>{showProblem(w, r.title)}</h1>
      <p className="facts"><Progress repair={r} />{r.urgent && r.status !== 'done' && <> <span className="tag urgent">{w.urgent}</span></>} {placeOf(w, data, manager, r.buildingId, r.unitId)}. {w.sentAt(w.ago(r.reportedOn))}</p>
      {r.status === 'review' && <IsItFixed repair={r} />}
      {open && r.sentBack && <p className="note back-note"><b>{w.stillOpen}</b><br />{r.sentBack}</p>}
      {!open && r.workDone && <div className="card"><b>{w.workDone}</b><p>{r.workDone}</p></div>}
      {r.details && <p className="report">{r.details}</p>}
      <Photos photos={r.photos} />
      {r.worker && r.status !== 'done' && <p className="report">{w.worker}: {r.worker}</p>}

      {(open || unfixed || r.notes.length > 0) && <h2>{w.notes}</h2>}
      {r.notes.length > 0 && <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{w.day(n.on)}</time><span className="grow">{noteShown(n.text)}{n.by && <small>{t(n.by)}</small>}</span></div></li>)}</ul>}
      {(open || unfixed) && (
        <>
          <Form submit={w.addNote} onSubmit={async () => { if (note.trim() && await addNote(r.id, note.trim())) setNote(''); }}>
            <Field label={unfixed ? w.stillWrong : w.somethingNew} required value={note} onChange={setNote} />
          </Form>
          <PhotoInput label={w.addPhotos} photos={[]} onChange={async (p) => { if (await addPhotos(r.id, p)) toast(w.photosSent); }} />
        </>
      )}
      {r.status === 'done' && <p className="end"><button onClick={again}>{w.again}</button></p>}
      {mayCancel && (
        <p className="end">{sure ? (
          <span className="sure">{w.takeBack}
            <button className="danger" onClick={() => void cancelRequest(r.id).then((gone) => { if (gone) { go('home'); toast(w.cancelled); } else setSure(false); })}>{w.cancel}</button>
            <button className="quiet" onClick={() => setSure(false)}>{w.keep}</button>
          </span>
        ) : <button className="quiet" onClick={() => setSure(true)}>{w.mistake}</button>}</p>
      )}
      {sent && <a className="button primary big all-done" href="#home">{w.close}</a>}
    </main>
  );
}
