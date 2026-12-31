import { useEffect, useState } from 'react';
import { ArrowRight, Check as Tick, ChevronDown, Phone, PhoneMissed } from 'lucide-react';
import { LIVE, closeRepair, markMissed, sendBack, updateRepair } from '@/data/store';
import type { Data, Manager, Repair } from '@/data/types';
import { addDays, money, plural, relative, showDay, today } from '@/lib/dates';
import { unitName } from '@/lib/logic';
import { Field, Form } from '@/ui/bits';
import { Photos } from '@/ui/Photos';
import { toast } from '@/ui/toast';
import { useKept } from '@/ui/useKept';
import './check.css';

/** Back to the check, with the report and the manager's answer as they were. */
const reopenCheck = (r: Repair) => updateRepair(r.id, { status: 'review', doneOn: null, managerSays: r.managerSays ?? '' });

const BACK = 'Still open: ';

/** How often the check already found it unfixed, from the notes that this leaves behind. */
function CameBack({ repair: r }: { repair: Repair }) {
  const times = r.notes.filter((n) => n.text.startsWith(BACK));
  if (!times.length) return null;
  return <p className="bad">Came back {times.length === 1 ? 'once' : `${times.length} times`}. Last time: {times[times.length - 1].text.slice(BACK.length)}</p>;
}

/** What the worker reported, what the manager said, and the two answers: closed, or still open. */
export function Verdict({ repair: r, onDone }: { repair: Repair; onDone?: () => void }) {
  const key = `statewide-why-${r.id}`;
  const [reason, setReason] = useKept<string | null>(key, null);
  const facts = [r.worker, r.finishedOn && `finished ${relative(r.finishedOn)}`, r.cost === null ? 'no material cost given' : `${money(r.cost)} in material`, r.hours != null && plural(r.hours, 'hour')].filter(Boolean).join(', ');
  const close = () => {
    if (!closeRepair(r)) return;
    onDone?.();
    toast('Closed and added to the history', () => reopenCheck(r));
  };
  return (
    <>
      <CameBack repair={r} />
      {r.workDone && <p className="reported"><small>What was done</small>{r.workDone}</p>}
      <p className="facts">{facts}</p>
      {r.managerSays && <p><span className={`tag ${r.managerSays === 'yes' ? 'yes' : 'urgent'}`}>The manager says it is {r.managerSays === 'yes' ? 'fixed' : 'not fixed'}</span></p>}
      {reason === null ? (
        <div className="acts even">
          <button className={r.managerSays === 'no' ? undefined : 'primary'} onClick={close}><Tick /> Closed</button>
          <button onClick={() => setReason('')}>Still open</button>
        </div>
      ) : (
        <Form submit="Keep it open" onSubmit={() => { setReason(null); sendBack(r.id, reason.trim()); onDone?.(); toast('Still open. It is back with the new requests.'); }} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>Cancel</button>}>
          <Field label="What is still wrong?" required value={reason} onChange={setReason} autoFocus />
        </Form>
      )}
    </>
  );
}

/** Missed calls only matter for the round they were made in, so they fade after this many days. */
const ROUND_MS = 5 * 86_400_000;
const CLOSED_SHOWN = 14;

/** One call per manager: everything reported finished in their buildings, closed or kept open while talking. */
export function Check({ data, repairId }: { data: Data; /** The job to start at, when a repair's page led here. */ repairId?: string }) {
  /** Jobs answered in this visit stay where they are, so a second click never lands on the next job. */
  const [handled, setHandled] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(() => {
    const job = data.repairs.find((r) => r.id === repairId && r.status === 'review');
    return job ? data.managers.find((m) => m.buildingIds.includes(job.buildingId))?.id ?? 'none' : null;
  });
  useEffect(() => {
    if (!repairId) return;
    // After the app has scrolled the new page to its top.
    const frame = requestAnimationFrame(() => document.getElementById(`job-${repairId}`)?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [repairId]);
  const missedOn = (id: string) => {
    const at = data.managers.find((m) => m.id === id)?.missedAt;
    return at && Date.now() - Date.parse(at) < ROUND_MS ? new Date(at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  };

  const finished = data.repairs.filter((r) => r.status === 'review');
  const managersOf = (r: Repair) => data.managers.filter((m) => m.buildingIds.includes(r.buildingId));
  const groups = [...data.managers, null]
    .map((m) => {
      const mine = data.repairs.filter((r) => (managersOf(r)[0] ?? null) === m);
      // What the manager calls unfixed comes first, what they already confirmed last.
      const rank = (r: Repair) => (r.managerSays === 'no' ? 0 : r.managerSays === 'yes' ? 2 : 1);
      const list = mine.filter((r) => r.status === 'review' || handled.includes(r.id)).sort((a, b) => rank(a) - rank(b) || a.number - b.number);
      return { m, id: m?.id ?? 'none', list, left: list.filter((r) => r.status === 'review'), waiting: mine.filter((r) => (r.status === 'new' || r.status === 'scheduled') && !handled.includes(r.id)) };
    })
    .filter((g) => g.list.length);
  const toCall = groups.filter((g) => g.left.length);
  /** The first manager still to call opens by itself. Whoever is open stays open when their last job is done. */
  const open = picked ?? toCall.find((g) => !missedOn(g.id))?.id ?? '';
  const closed = data.repairs.filter((r) => r.status === 'done' && r.finishedOn && r.finishedOn > addDays(today(), -CLOSED_SHOWN) && !handled.includes(r.id))
    .sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!));
  const place = (r: Repair) => `${data.buildings.find((b) => b.id === r.buildingId)?.name}, ${unitName(data, r.unitId)}`;
  const done = (group: string, ids: string[]) => { setPicked(group); setHandled((all) => [...new Set([...all, ...ids])]); };
  const noAnswer = (id: string) => {
    markMissed(id);
    setPicked(null);
  };
  /** Whoever did not pick up comes last. */
  const nextCall = toCall.find((g) => g.m && !missedOn(g.id)) ?? toCall.find((g) => g.m);
  const goTo = (id: string) => {
    setPicked(id);
    // The call above folds up first, which moves everything.
    requestAnimationFrame(() => {
      const who = document.getElementById(`call-${id}`);
      who?.scrollIntoView({ block: 'start' });
      who?.querySelector<HTMLElement>('.who')?.focus({ preventScroll: true });
    });
  };
  /** Managers without finished work, so it is clear that nobody was forgotten. */
  const quiet = data.managers.filter((m) => !groups.some((g) => g.m === m)).map((m) => {
    const others = data.managers.filter((o) => o !== m && o.buildingIds.some((b) => m.buildingIds.includes(b)));
    const open = data.repairs.filter((r) => r.status !== 'done' && m.buildingIds.includes(r.buildingId)).length;
    return { m, detail: [open ? plural(open, 'open job') : 'No open jobs', others.length && `shares buildings with ${others.map((o) => o.name).join(', ')}`].filter(Boolean).join(', ') };
  });
  const answered = data.repairs.filter((r) => handled.includes(r.id) && r.status !== 'review');
  const closedNow = answered.filter((r) => r.status === 'done').length;
  const phoneOf = (m: Manager) => m.phone ? <a className="button" href={`tel:${m.phone}`}><Phone /> {m.phone}</a>
    : LIVE ? <a className="button quiet" href="#people">Add a phone number</a> : <span className="facts">No phone number</span>;

  return (
    <main className="column">
      <h1>Weekly check</h1>
      {!finished.length && answered.length > 0
        ? <p className="all-checked" role="status"><Tick aria-hidden /> <span><b>All done.</b> {closedNow} closed, {answered.length - closedNow} still open.</span></p>
        : <p className="facts">{finished.length ? `${plural(finished.length, 'finished job')} to check, ${plural(toCall.filter((g) => g.m).length, 'manager')} left to call.`
        : data.repairs.length ? 'Everything finished has been checked.' : 'No repairs recorded yet. Finished work shows up here by itself.'}</p>}
      {!groups.length && data.repairs.length > 0 && <p className="empty">Finished work shows up here by itself.</p>}
      {groups.map(({ m, id, list, left, waiting }) => {
        const sure = left.filter((r) => r.managerSays === 'yes');
        const shown = open === id;
        return (
          <section className={`call ${shown ? '' : 'folded'}`} key={id} id={`call-${id}`}>
            <header>
              <button className="who" aria-expanded={shown} onClick={() => setPicked(shown ? '' : id)}>
                <ChevronDown aria-hidden />
                <span><b>{m?.name ?? 'No manager set'}</b><small>{left.length ? `${plural(left.length, 'job')} to check` : 'All checked'}</small></span>
              </button>
              {!left.length ? <span className="tag yes">Done</span> : missedOn(id) && <span className="tag review">No answer, {missedOn(id)}</span>}
              {m && phoneOf(m)}
              {shown && m && left.length > 0 && <button onClick={() => noAnswer(id)}><PhoneMissed /> No answer</button>}
            </header>
            {shown && (
              <>
                {!m && <p className="facts">Nobody is set as the manager of these buildings{LIVE && <>. <a href="#people">Choose one on the People page</a></>}.</p>}
                {sure.length > 1 && (
                  <div className="acts">
                    <button onClick={() => { sure.forEach(closeRepair); done(id, sure.map((r) => r.id)); toast(`${sure.length} closed`, () => sure.forEach(reopenCheck)); }}><Tick /> Close the {sure.length} the manager confirmed</button>
                  </div>
                )}
                {list.map((r) => {
                  const others = managersOf(r).slice(1);
                  return r.status !== 'review' ? (
                    <article className="card answered" key={r.id}>
                      <div><h3><a href={`#repair-${r.id}`}>{r.title}</a></h3><small>{place(r)}</small></div>
                      <span className={`tag ${r.status === 'done' ? 'yes' : 'urgent'}`}>{r.status === 'done' ? 'Closed' : 'Still open'}</span>
                      {r.status === 'done' && <button className="quiet" onClick={() => reopenCheck(r)}>Undo</button>}
                    </article>
                  ) : (
                    <article className="card" key={r.id} id={`job-${r.id}`}>
                      <div><h3><a href={`#repair-${r.id}`}>{r.title}</a></h3><small>{place(r)}</small></div>
                      {others.length > 0 && <p className="facts">Also manages this building: {others.map((o) => [o.name, o.phone].filter(Boolean).join(', ')).join('. ')}</p>}
                      <p className="reported"><small>Reported {relative(r.reportedOn)}</small>{r.details}</p>
                      <Photos photos={r.photos} />
                      <Verdict repair={r} onDone={() => done(id, [r.id])} />
                    </article>
                  );
                })}
                {!left.length && nextCall && <button className="primary next-call" onClick={() => goTo(nextCall.id)}>{missedOn(nextCall.id) ? `Try ${nextCall.m!.name} again` : `Next, call ${nextCall.m!.name}`} <ArrowRight /></button>}
                {waiting.length > 0 && (
                  <details className="fold">
                    <summary><b>Not finished yet</b><span className="num">{waiting.length}</span></summary>
                    <ul className="rows">{waiting.map((r) => <li key={r.id}><a href={`#repair-${r.id}`}><span className="grow"><b>{r.title}</b><small>{place(r)}. {r.status === 'new' ? 'Not passed on yet. ' : r.worker ? `${r.worker}. ` : 'No worker yet. '}Sent {relative(r.reportedOn)}</small></span></a></li>)}</ul>
                  </details>
                )}
              </>
            )}
          </section>
        );
      })}
      {quiet.length > 0 && data.repairs.length > 0 && (
        <details className="fold done-jobs">
          <summary><b>Managers with nothing to check</b><span className="num">{quiet.length}</span></summary>
          <ul className="rows">{quiet.map(({ m, detail }) => <li key={m.id}><div><span className="grow"><b>{m.name}</b><small>{detail}</small></span>{phoneOf(m)}</div></li>)}</ul>
        </details>
      )}
      {closed.length > 0 && (
        <details className="fold done-jobs">
          <summary><b>Closed, finished in the last 2 weeks</b><span className="num">{closed.length}</span></summary>
          <ul className="rows">{closed.map((r) => (
            <li key={r.id}><div><span className="grow"><b><a href={`#repair-${r.id}`}>{r.title}</a></b><small>{place(r)}. {r.worker && `${r.worker}. `}{showDay(r.finishedOn!, false)}</small></span>
              <button className="quiet" onClick={() => { reopenCheck(r); toast('Back in the check'); }}>Undo</button></div></li>
          ))}</ul>
        </details>
      )}
    </main>
  );
}
