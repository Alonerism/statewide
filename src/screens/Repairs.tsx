import { useEffect, useState } from 'react';
import { CalendarDays, Check, CircleCheck, List, Phone, UsersRound } from 'lucide-react';
import { addNote, addPhotos, deleteRepair, finishWork, reopenRepair, sendBack, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today } from '@/lib/dates';
import { noteShown, titleShown } from '@/lib/problems';
import { codeName, costOf, isPutAway, isStuck, missingFrom, unitName, workersOf, callLink } from '@/lib/logic';
import { CorrectRepair, EarlierVisits, TenantThen } from '@/ui/RepairExtras';
import { REPAIR_TYPES, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon } from '@/ui/kind';
import { go, linkTo, rememberHere } from '@/lib/route';
import { closedRepairs, NOTHING, readPick, routeOf, viewOf, type Pick, type RepairsView } from '@/lib/closed';
import { ClosedRepairs } from './ClosedRepairs';
import { BuildingPicker } from '@/ui/BuildingPicker';
import { CameFrom } from '@/ui/CameFrom';
import { BuildingName } from '@/ui/BuildingName';
import { DeleteButton, Dialog, Field, Form, Status } from '@/ui/bits';
import { PhotoInput, Photos } from '@/ui/Photos';
import { VisitCalendar, WorkerBoard } from '@/ui/RepairViews';
import { FinishForm, WorkForm } from '@/ui/forms';
import { SendJob, WorkerPicker } from '@/ui/Assign';
import { PassOn } from '@/ui/PassOn';
import { toast } from '@/ui/toast';
import { useKept } from '@/ui/useKept';
import './repairs.css';
import { say, t } from '@/lib/language';
import { rich } from '@/ui/words';

const unfixed = (r: Repair) => r.status === 'review' && r.managerSays === 'no';

/** The visit day went by, the worker is held up, nothing has moved for too long, or the manager says it is not fixed. */
const needsCall = (r: Repair) => unfixed(r) || r.status === 'scheduled' && (Boolean(r.stuck) || (isPutAway(r) && !r.toldOn) || (r.scheduledOn !== null && r.scheduledOn < today()) || isStuck(r));

/** Why a job is held up, and who to call about it. */
function CallAbout({ data, repair: r }: { data: Data; repair: Repair }) {
  const manager = data.managers.find((m) => m.buildingIds.includes(r.buildingId));
  const to = data.dispatchers?.[0];
  const worker = r.worker && { name: r.worker, phone: r.workerPhone || data.workers?.find((w) => w.name === r.worker)?.phone };
  const [why, who] = isPutAway(r) && !r.toldOn ? [t('{name} put this away {when}', { name: to?.name ?? t('Someone'), when: relative(r.putAwayOn!) }), to]
    : unfixed(r) ? [t('The manager says it is not fixed'), manager]
    : r.stuck ? [r.stuck, worker || to]
      : r.scheduledOn && r.scheduledOn < today() ? [t('The visit was {when} and nobody reported back', { when: relative(r.scheduledOn) }), worker || to]
        : r.worker ? [t('No news since {when}', { when: relative(r.toldOn ?? r.reportedOn) }), worker]
          : [t('Reported {when}, and still no worker', { when: relative(r.reportedOn) }), to];
  return <span className="call-about"><span className="why">{why}</span>{who && (who.phone ? <a href={callLink(who.phone)}><Phone aria-hidden /> {t('Call {name}', { name: who.name })}, {who.phone}</a> : <span>{t('Call {name}', { name: who.name })}</span>)}</span>;
}

export function Repairs({ data, route }: { data: Data; route: string }) {
  const at = viewOf(route);
  const [pick, setPick] = useState(() => readPick(route));
  /** New requests that wait. Everything else goes into the message. */
  const [held, setHeld] = useState<string[]>([]);
  /** The job whose report the office is writing down, usually with the worker on the phone. */
  const [logging, setLogging] = useState('');
  useEffect(() => {
    // Every real move reads the address, also one to this same page.
    const moved = () => { try { setPick(readPick(decodeURIComponent(location.hash.slice(1)))); } catch { setPick(NOTHING); } };
    addEventListener('hashchange', moved);
    return () => removeEventListener('hashchange', moved);
  }, []);
  const change = (part: Partial<Pick>) => {
    const next = { ...pick, ...part };
    setPick(next);
    rememberHere(routeOf(at, next));
  };
  const logged = data.repairs.find((r) => r.id === logging);
  const { building } = pick;
  const open = data.repairs.filter((r) => r.status !== 'done' && (!building || r.buildingId === building));
  const tab = (id: RepairsView) => ({ href: linkTo(routeOf(id, id === at ? pick : { ...NOTHING, building })), 'aria-current': at === id ? ('page' as const) : undefined });
  const oldest = (a: Repair, b: Repair) => a.reportedOn.localeCompare(b.reportedOn);
  const urgentFirst = (a: Repair, b: Repair) => Number(b.urgent) - Number(a.urgent) || oldest(a, b);
  const fresh = open.filter((r) => r.status === 'new').sort(urgentFirst);
  const to = data.dispatchers?.[0];
  const groups: { id: string; name: string; about: string; list: Repair[] }[] = [
    { id: 'fresh', name: t('New requests'), about: to ? t('Nobody has these yet. Send them to {name}, who picks the worker.', { name: to.name }) : t('Nobody has these yet. Send them to a worker.'), list: fresh },
    { id: 'held-up', name: t('Held up'), about: t('Something went wrong with these. Each one says who to call.'), list: open.filter(needsCall).sort(urgentFirst) },
    { id: 'under-way', name: t('Being worked on'), about: t('Nothing to do here. When a worker calls to say it is done, press “It is finished”.'), list: open.filter((r) => r.status === 'scheduled' && !needsCall(r)).sort(urgentFirst) },
    { id: 'finished', name: t('Finished#many'), about: t('These wait for the weekly check, where the manager confirms and they get closed.'), list: open.filter((r) => r.status === 'review' && !unfixed(r)).sort(oldest) },
  ];
  const titles: Record<RepairsView, string> = { list: t('Open repairs'), workers: t('Who has what'), calendar: t('Visits'), closed: t('Closed repairs') };
  return (
    <main className={at === 'list' ? 'column' : 'repairs-wide'}>
      <div className="title">
        <h1>{titles[at]}</h1>
        {at === 'workers' && <a className="button" href="#workers">{t('Add or edit workers')}</a>}
      </div>
      <div className="views">
        <nav className="chips links" aria-label={t('Repair views')}>
          <a {...tab('list')}><List /> {t('List')}</a>
          <a {...tab('workers')}><UsersRound /> {t('Workers')}</a>
          <a {...tab('calendar')}><CalendarDays /> {t('Calendar')}</a>
          <a {...tab('closed')}><CircleCheck /> {t('All closed')}</a>
        </nav>
        <BuildingPicker data={data} value={building} closed={at === 'closed' ? closedRepairs(data, { ...pick, building: '' }) : undefined} onPick={(id) => change({ building: id })} />
      </div>
      {at === 'closed' && <ClosedRepairs data={data} pick={pick} onPick={change} />}
      {at === 'workers' && <WorkerBoard data={data} repairs={open} />}
      {at === 'calendar' && <VisitCalendar data={data} repairs={open} finished={data.repairs.filter((r) => r.status === 'done' && (!building || r.buildingId === building))} />}
      {at === 'list' && !open.length && <p className="empty">{t('No open repairs here.')}</p>}
      {at === 'list' && groups.filter((g) => g.list.length).map(({ id, name, about, list }) => (
        <section className="year repair-group" key={id}>
          <h3>{name}<small>{list.length}</small></h3>
          <p className="facts">{about}{id === 'finished' && <> <a href="#check">{t('Open the weekly check')}</a></>}</p>
          {id === 'fresh' && <PassOn data={data} repairs={fresh.filter((r) => !held.includes(r.id))} />}
          <ul className="rows">
            {list.map((r) => (
              <li key={r.id} className={`${r.status === 'scheduled' ? 'loggable' : id === 'fresh' && fresh.length > 1 ? 'pickable' : ''}`}>
                {id === 'fresh' && fresh.length > 1 && <input type="checkbox" aria-label={t('Send {title}', { title: titleShown(r.title) })} checked={!held.includes(r.id)} onChange={(e) => setHeld(e.target.checked ? held.filter((x) => x !== r.id) : [...held, r.id])} />}
                <div className="job-line">
                  <a href={`#repair-${r.id}`}>
                    <KindIcon title={r.title} type={r.type} />
                    <span className="grow">
                      <b>{titleShown(r.title)}</b>
                      <small><Where data={data} repair={r} />. {r.worker ? `${r.worker}. ` : r.status === 'scheduled' ? `${to ? t('{name} is picking a worker', { name: to.name }) : t('No worker yet')}. ` : ''}{r.status === 'review' ? reportLine(r) : t('Reported {when}#repair', { when: relative(r.reportedOn) })}</small>
                      {r.status === 'review' && missingFrom(r).length > 0 && <small className="why">{t('Missing: {things}', { things: missingFrom(r).join(', ') })}</small>}
                    </span>
                    <Status repair={r} />
                  </a>
                  {id === 'held-up' && <CallAbout data={data} repair={r} />}
                </div>
                {r.status === 'scheduled' && <button aria-label={t('{name} is finished', { name: titleShown(r.title) })} onClick={() => setLogging(r.id)}>{t('It is finished#repair')}</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {logged && <LogWork data={data} repair={logged} onClose={() => setLogging('')} />}
    </main>
  );
}

/** The building's code and name, and the apartment. */
function Where({ data, repair: r }: { data: Data; repair: Repair }) {
  const b = data.buildings.find((x) => x.id === r.buildingId);
  return <><BuildingName building={b} />, {unitName(data, r.unitId)}</>;
}

const reportLine = (r: Repair) => [r.finishedOn ? t('Finished {when}', { when: relative(r.finishedOn) }) : t('Finished'), r.cost !== null && t('{cost} in material', { cost: money(r.cost) }), r.hours != null && plural(r.hours, 'hour')].filter(Boolean).join(', ');

/** The office writes down what the worker said, and sees which building or apartment it is filed under. */
function LogWork({ data, repair: r, onClose }: { data: Data; repair: Repair; onClose: () => void }) {
  const place = `${codeName(data.buildings.find((b) => b.id === r.buildingId))}, ${unitName(data, r.unitId)}`;
  return (
    <Dialog title={r.status === 'review' ? t('Edit the report') : t('Finished: {title}#repair', { title: titleShown(r.title) })} onClose={onClose}>
      <p className="facts">{place}. {t('Fill this in when the worker calls or texts you instead of using the link.')}</p>
      <WorkForm key={r.id} repair={r} submit={t('Save')} suggestions={workersOf(data)} onSend={async (work, photos, was) => {
        const ok = await finishWork(r.id, work, photos, was);
        if (ok) { onClose(); toast(t('Filed under {place}. It is in the weekly check.', { place })); }
        return ok;
      }} />
    </Dialog>
  );
}

/** Not fixed, says the manager. That can't wait for the weekly check. */
function PassAgain({ repair: r }: { repair: Repair }) {
  const [reason, setReason] = useKept<string | null>(`statewide-again-${r.id}`, null);
  if (reason === null) return <div className="acts"><button className="primary" onClick={() => setReason('')}>{t('Send it out again')}</button></div>;
  return (
    <Form submit={t('Put it with the new requests')} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>{t('Cancel')}</button>}
      onSubmit={() => { setReason(null); sendBack(r.id, reason.trim()); toast(t('It is back with the new requests.')); }}>
      <Field label={t('What is still wrong?')} required value={reason} onChange={setReason} autoFocus />
    </Form>
  );
}

const steps: [Repair['status'], string][] = [['new', say('Reported')], ['scheduled', say('Sent out')], ['review', say('Finished')], ['done', say('Closed')]];

export function Steps({ repair }: { repair: Repair }) {
  const at = steps.findIndex(([s]) => s === repair.status);
  return (
    <ol className="steps">
      {steps.map(([s, label], i) => (
        <li key={s} className={i < at || repair.status === 'done' ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
          <i>{i < at || repair.status === 'done' ? <Check /> : i + 1}</i>{t(label)}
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
  const before = data.repairs.filter((x) => x.id !== r.id && x.unitId === r.unitId && x.buildingId === r.buildingId && x.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const to = data.dispatchers?.[0];
  const manager = data.managers.find((m) => m.buildingIds.includes(building.id));
  const home = unit ? `unit-${unit.id}` : `building-${building.id}`;
  const missing = missingFrom(r);
  const pictures = [...r.photos, ...(r.receipts ?? [])];
  const missed = r.status === 'scheduled' && r.scheduledOn !== null && r.scheduledOn < today();

  return (
    <main className="column">
      <CameFrom data={data} {...(r.status === 'done' ? { href: home, label: unit ? t('{building}, apt {label}', { building: building.name, label: unit.label }) : building.name } : { href: 'repairs', label: t('Open repairs') })} />
      <div className="title lead">
        <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
        <div className="grow">
          <h1>{titleShown(r.title)}</h1>
          <p className="facts">{rich('{place}. Sent by {name} {when}. Work order {n}.', { place: <a href={`#${home}`}><Where data={data} repair={r} /></a>, name: t(r.reportedBy), when: relative(r.reportedOn), n: r.number })}</p>
        </div>
      </div>
      <Steps repair={r} />

      <div className="sides">
        <section className="card next">
          {open === 'assign' && r.status !== 'review' && r.status !== 'done' ? (
            <>
              <h2>{t('Who and when')}</h2>
              <WorkerPicker data={data} repair={r} />
              {r.worker && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
              <div className="acts more"><button className="quiet" onClick={() => setOpen(null)}>{t('Close')}</button></div>
            </>
          ) : r.status === 'new' ? (
            <>
              <h2>{r.sentBack ? t('Still open: send it out again') : t('Next: send it out')}</h2>
              <p>{r.sentBack || (to ? t('It goes to {name}, who picks the worker.', { name: to.name }) : t('Copies a ready message with a link where the worker reports back.'))}</p>
              <div className="acts">
                <PassOn data={data} repairs={[r]} />
                <button className="quiet" onClick={() => setOpen('assign')}>{t('Set who and when')}</button>
                <button className="quiet" onClick={() => setOpen('work')}>{t('Already fixed')}</button>
              </div>
            </>
          ) : r.status === 'scheduled' && (
            <>
              <h2>{r.scheduledOn ? t(missed ? '{name} was due {day}' : '{name} is going {day}', { name: r.worker || t('Someone'), day: showDay(r.scheduledOn, false) }) : r.worker ? t('{name} has this job', { name: r.worker }) : t('Waiting for a worker')}</h2>
              {r.stuck && <p className="note back-note"><b>{t('{name} can’t finish yet', { name: r.worker || t('The worker') })}</b><br />{r.stuck}</p>}
              {(r.worker || missed || !isPutAway(r)) && <p>{missed ? t('The visit date has passed. Was it fixed?') : r.worker ? `${r.toldOn ? t('Sent to {who} {when}#repair', { who: r.worker, when: relative(r.toldOn) }) : t('Not sent to {who} yet#repair', { who: r.worker })}. ${t('You will see it here when it is finished.')}` : to ? t('{name} is picking a worker.', { name: to.name }) : t('You will see it here when the worker reports it finished.')}</p>}
              {isPutAway(r) && <p className="note">{t('{name} put this away {when}', { name: to?.name ?? t('Someone'), when: relative(r.putAwayOn!) })}. {t('The job is still open.')} <button className="link" onClick={() => updateRepair(r.id, { putAwayOn: null })}>{t('Put it back')}</button></p>}
              {r.worker && !r.toldOn && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
              <div className="acts">
                <button className={r.worker && !r.toldOn ? undefined : 'primary'} onClick={() => setOpen('work')}><Check /> {t('It is finished#repair')}</button>
                {!to && <PassOn data={data} repairs={[r]} again />}
                <button className="quiet" onClick={() => setOpen('assign')}>{t('Set who and when')}</button>
                {!r.worker && <button className="quiet" onClick={() => updateRepair(r.id, { status: 'new' })}>{t('Not sent out after all')}</button>}
              </div>
            </>
          )}
          {r.status === 'review' && (
            <>
              <h2>{r.worker ? t('{name} is finished', { name: r.worker }) : t('The work is finished')}</h2>
              {r.workDone && <p>{r.workDone}</p>}
              <p className="facts">{reportLine(r)}</p>
              {r.managerSays && <p><span className={`tag ${r.managerSays === 'yes' ? 'yes' : 'urgent'}`}>{r.managerSays === 'yes' ? t('The manager says it is fixed') : t('The manager says it is not fixed')}</span></p>}
              {missing.length > 0 && <p className="why">{t('Missing from the report: {things}', { things: missing.join(', ') })}</p>}
              {unfixed(r) && <PassAgain repair={r} />}
              <div className="acts"><button className={missing.length && !unfixed(r) ? 'primary' : undefined} onClick={() => setOpen('work')}>{missing.length ? t('Add what is missing') : t('Edit the report')}</button></div>
              <p className="facts">{rich('It gets closed in the {check}, after a call with the manager.', { check: <a href={`#check-${r.id}`}>{t('weekly check')}</a> })}</p>
            </>
          )}
          {r.status === 'done' && (
            <>
              <h2>{t('Fixed {day}', { day: showDay(r.doneOn!) })}</h2>
              {r.workDone && <p>{r.workDone}</p>}
              <p className="facts">{[r.worker && t('By {name}', { name: r.worker }), costOf(r) !== null && money(costOf(r)!), r.hours != null && plural(r.hours, 'hour'), r.approvedBy && t('closed by {name}', { name: t(r.approvedBy) }), r.doneOn! > r.reportedOn ? t('{days} after it was sent in', { days: plural(daysBetween(r.reportedOn, r.doneOn!), 'day') }) : t('the same day')].filter(Boolean).join(', ')}</p>
              <div className="acts">
                <button onClick={() => setOpen('finish')}>{r.cost === null ? t('Add the cost') : t('Edit')}</button>
                <button className="quiet" onClick={() => reopenRepair(r)}>{t('Reopen')}</button>
              </div>
            </>
          )}
        </section>

        <aside className="card about-job" aria-label={t('About this repair')}>
          <dl>
            {unit && <div><dt>{t('Tenant')}</dt><dd>{unit.tenant || t('Vacant')}{unit.phone && <a href={callLink(unit.phone)}>{unit.phone}</a>}</dd></div>}
            {manager && <div><dt>{t('Building manager')}</dt><dd>{manager.name}{manager.phone && <a href={callLink(manager.phone)}>{manager.phone}</a>}</dd></div>}
          </dl>
          <TenantThen repair={r} unit={unit} />
          <label className="field">{t('Type')}
            <select value={typeOf(r)} onChange={(e) => updateRepair(r.id, { type: e.target.value as RepairType })}>
              {REPAIR_TYPES.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
            </select>
          </label>
          {r.status !== 'done' && <label className="check"><input type="checkbox" checked={r.urgent} onChange={(e) => updateRepair(r.id, { urgent: e.target.checked })} /> {t('This is urgent')}</label>}
          <CorrectRepair data={data} repair={r} />
        </aside>

        <div className="rest">
          <EarlierVisits repair={r} />

          {(r.details || pictures.length > 0) && <h2>{t('The report')}</h2>}
          {r.details && <p className="report">{r.details}</p>}
          <Photos photos={pictures} />
          {r.status !== 'done' && <PhotoInput after={r.status === 'review'} photos={[]} onChange={(p) => addPhotos(r.id, p)} />}

          <h2>{t('Notes')}</h2>
          <p className="facts">{t('The building manager can read these.')}</p>
          {r.notes.length > 0 && (
            <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{noteShown(n.text)}{n.by && <small>{t(n.by)}</small>}</span></div></li>)}</ul>
          )}
          <form className="inline" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; const text = note.trim(); setNote(''); void addNote(r.id, text).then((ok) => { if (!ok) setNote(text); }); }}>
            <input id="note" aria-label={t('New note')} placeholder={t('Write a note')} value={note} onChange={(e) => setNote(e.target.value)} />
            <button>{t('Add note')}</button>
          </form>

          {before.length > 0 && (
            <>
              <h2>{unit ? t('Fixed before in this apartment') : t('Fixed before in this building')}</h2>
              <ul className="rows">
                {before.slice(0, 5).map((x) => (
                  <li key={x.id}><a href={`#repair-${x.id}`}><KindIcon title={x.title} type={x.type} /><span className="grow"><b>{titleShown(x.title)}</b><small>{showDay(x.doneOn!)}. {x.workDone}</small></span></a></li>
                ))}
              </ul>
            </>
          )}
          <p className="end"><DeleteButton what="repair" onDelete={() => { go(home); deleteRepair(r.id); }} /></p>
        </div>
      </div>
      {open === 'finish' && <FinishForm data={data} repair={r} onClose={() => setOpen(null)} />}
      {open === 'work' && <LogWork data={data} repair={r} onClose={() => setOpen(null)} />}
    </main>
  );
}
