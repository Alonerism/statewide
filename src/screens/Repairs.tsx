import { useState } from 'react';
import { CalendarDays, Check, CircleCheck, List, UsersRound } from 'lucide-react';
import { addNote, addPhotos, deleteRepair, finishWork, reopenRepair, sendBack, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today } from '@/lib/dates';
import { noteShown, titleShown } from '@/lib/problems';
import { byName, costOf, isStuck, missingFrom, unitName, workersOf, callLink } from '@/lib/logic';
import { CorrectRepair, EarlierVisits, TenantThen } from '@/ui/RepairExtras';
import { REPAIR_TYPES, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon } from '@/ui/kind';
import { go } from '@/lib/route';
import { CameFrom } from '@/ui/CameFrom';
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
const needsCall = (r: Repair) => unfixed(r) || r.status === 'scheduled' && (Boolean(r.stuck) || (r.scheduledOn !== null && r.scheduledOn < today()) || isStuck(r));

export function Repairs({ data, view }: { data: Data; view: string }) {
  const [building, setBuilding] = useState('');
  /** New requests that wait. Everything else goes into the message. */
  const [held, setHeld] = useState<string[]>([]);
  /** The job whose report the office is writing down, usually with the worker on the phone. */
  const [logging, setLogging] = useState('');
  const logged = data.repairs.find((r) => r.id === logging);
  const open = data.repairs.filter((r) => r.status !== 'done' && (!building || r.buildingId === building));
  const at = view === 'workers' || view === 'calendar' || view === 'closed' ? view : 'list';
  const tab = (id: string) => ({ href: id === 'list' ? '#repairs' : `#repairs-${id}`, 'aria-current': at === id ? ('page' as const) : undefined });
  const oldest = (a: Repair, b: Repair) => a.reportedOn.localeCompare(b.reportedOn);
  const urgentFirst = (a: Repair, b: Repair) => Number(b.urgent) - Number(a.urgent);
  const fresh = open.filter((r) => r.status === 'new').sort((a, b) => urgentFirst(a, b) || oldest(a, b));
  const groups: [string, Repair[]][] = [
    [t('New, pass these on'), fresh],
    [t('Call about these'), open.filter(needsCall).sort((a, b) => urgentFirst(a, b) || oldest(a, b))],
    [t('Passed on#many'), open.filter((r) => r.status === 'scheduled' && !needsCall(r)).sort((a, b) => urgentFirst(a, b) || oldest(a, b))],
    [t('Finished, to check this week'), open.filter((r) => r.status === 'review' && !unfixed(r)).sort(oldest)],
  ];
  return (
    <main className={at === 'list' || at === 'closed' ? 'column' : undefined}>
      <div className="title">
        <h1>{at === 'closed' ? t('Closed repairs') : t('Open repairs')}</h1>
        {at === 'workers' && <a className="button" href="#workers">{t('Add or edit workers')}</a>}
      </div>
      <div className="views">
        <nav className="chips links" aria-label={t('Repair views')}>
          <a {...tab('list')}><List /> {t('List')}</a>
          <a {...tab('workers')}><UsersRound /> {t('Workers')}</a>
          <a {...tab('calendar')}><CalendarDays /> {t('Calendar')}</a>
          <a {...tab('closed')}><CircleCheck /> {t('All closed')}</a>
        </nav>
        <select aria-label={t('Building')} value={building} onChange={(e) => setBuilding(e.target.value)}>
          <option value="">{t('All buildings')}</option>
          {[...data.buildings].sort(byName).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {at === 'closed' && <Closed data={data} building={building} />}
      {at === 'workers' && <WorkerBoard data={data} repairs={open} />}
      {at === 'calendar' && <VisitCalendar data={data} repairs={open} />}
      {at === 'list' && !open.length && <p className="empty">{t('No open repairs here.')}</p>}
      {at === 'list' && groups.filter(([, list]) => list.length).map(([name, list]) => (
        <section className="year" key={name}>
          <h3>{name}<small>{list.length}</small></h3>
          {list === fresh && <PassOn data={data} repairs={fresh.filter((r) => !held.includes(r.id))} />}
          {list.every((r) => r.status === 'review' && !unfixed(r)) && <p className="facts"><a href="#check">{t('Open the weekly check')}</a></p>}
          <ul className="rows">
            {list.map((r) => (
              <li key={r.id} className={r.status === 'scheduled' ? 'loggable' : list === fresh && fresh.length > 1 ? 'pickable' : undefined}>
                {list === fresh && fresh.length > 1 && <input type="checkbox" aria-label={t('Pass on {title}', { title: titleShown(r.title) })} checked={!held.includes(r.id)} onChange={(e) => setHeld(e.target.checked ? held.filter((x) => x !== r.id) : [...held, r.id])} />}
                <a href={`#repair-${r.id}`}>
                  <KindIcon title={r.title} type={r.type} hot={r.urgent} />
                  <span className="grow">
                    <b>{titleShown(r.title)}</b>
                    <small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. {r.worker ? `${r.worker}. ` : r.status === 'scheduled' ? `${t('No worker yet')}. ` : ''}{r.status === 'review' ? reportLine(r) : t('Sent {when}#repair', { when: relative(r.reportedOn) })}</small>
                    {r.status === 'scheduled' && r.stuck && <small className="why">{r.stuck}</small>}
                    {unfixed(r) && <small className="why">{t('The manager says it is not fixed')}</small>}
                    {r.status === 'review' && missingFrom(r).length > 0 && <small className="why">{t('Missing: {things}', { things: missingFrom(r).join(', ') })}</small>}
                  </span>
                  <Status repair={r} />
                </a>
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

const reportLine = (r: Repair) => [r.finishedOn ? t('Finished {when}', { when: relative(r.finishedOn) }) : t('Finished'), r.cost !== null && t('{cost} in material', { cost: money(r.cost) }), r.hours != null && plural(r.hours, 'hour')].filter(Boolean).join(', ');

/** The office writes down what the worker said, and sees which building or apartment it is filed under. */
function LogWork({ data, repair: r, onClose }: { data: Data; repair: Repair; onClose: () => void }) {
  const place = `${data.buildings.find((b) => b.id === r.buildingId)?.name}, ${unitName(data, r.unitId)}`;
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
  if (reason === null) return <div className="acts"><button className="primary" onClick={() => setReason('')}>{t('Pass it on again')}</button></div>;
  return (
    <Form submit={t('Put it with the new requests')} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>{t('Cancel')}</button>}
      onSubmit={() => { setReason(null); sendBack(r.id, reason.trim()); toast(t('It is back with the new requests.')); }}>
      <Field label={t('What is still wrong?')} required value={reason} onChange={setReason} autoFocus />
    </Form>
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
      const all = [r.number, r.title, titleShown(r.title), r.details, r.workDone, r.worker, place(r), showDay(r.doneOn!)].join(' ').toLowerCase();
      // "7" is worker 7 or apartment 7, not every address with a 7 in it.
      return words.every((w) => (/^\d+$/.test(w) ? new RegExp(`(^|\\D)${w}(\\D|$)`).test(all) : all.includes(w)));
    })
    .sort((a, b) => b.doneOn!.localeCompare(a.doneOn!) || b.number - a.number);
  return (
    <>
      <input type="search" aria-label={t('Search closed repairs')} placeholder={t('Worker, problem, apartment or work order number')} value={text} onChange={(e) => { setText(e.target.value); setShown(PAGE); }} />
      {!list.length && <p className="empty">{words.length ? t('Nothing matches.') : t('No closed repairs here yet.')}</p>}
      <ul className="rows">
        {list.slice(0, shown).map((r) => (
          <li key={r.id}>
            <a href={`#repair-${r.id}`}>
              <KindIcon title={r.title} type={r.type} />
              <span className="grow"><b>{titleShown(r.title)}</b><small>{place(r)}. {r.worker && `${r.worker}. `}{showDay(r.doneOn!)}. {t('Work order {n}', { n: r.number })}</small></span>
              {r.cost !== null && <span className="num">{money(r.cost)}</span>}
            </a>
          </li>
        ))}
      </ul>
      {list.length > shown && <button className="quiet" onClick={() => setShown(shown + PAGE)}>{t('Show more of {n}', { n: list.length })}</button>}
    </>
  );
}

const steps: [Repair['status'], string][] = [['new', say('Sent in')], ['scheduled', say('Passed on')], ['review', say('Finished')], ['done', say('Closed')]];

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
  const where = unitName(data, r.unitId);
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
          <p className="facts">{rich('{place}. Sent by {name} {when}. Work order {n}.', { place: <a href={`#${home}`}>{building.name}, {where}</a>, name: t(r.reportedBy), when: relative(r.reportedOn), n: r.number })}</p>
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
              <h2>{r.sentBack ? t('Still open: pass it on again') : t('Next: pass it on')}</h2>
              <p>{r.sentBack || (to ? t('It goes to {name}, who picks the worker.', { name: to.name }) : t('Copies a ready message with a link where the worker reports back.'))}</p>
              <div className="acts">
                <PassOn data={data} repairs={[r]} />
                <button className="quiet" onClick={() => setOpen('assign')}>{t('Set who and when')}</button>
                <button className="quiet" onClick={() => setOpen('work')}>{t('Already fixed')}</button>
              </div>
            </>
          ) : r.status === 'scheduled' && (
            <>
              <h2>{r.scheduledOn ? t(missed ? '{name} was due {day}' : '{name} is going {day}', { name: r.worker || t('Someone'), day: showDay(r.scheduledOn, false) }) : r.worker ? t('Passed on to {name}', { name: r.worker }) : t('Passed on#many')}</h2>
              {r.stuck && <p className="note back-note"><b>{t('{name} can’t finish yet', { name: r.worker || t('The worker') })}</b><br />{r.stuck}</p>}
              <p>{missed ? t('The visit date has passed. Was it fixed?') : r.worker ? `${r.toldOn ? t('Sent to {who} {when}#repair', { who: r.worker, when: relative(r.toldOn) }) : t('Not sent to {who} yet#repair', { who: r.worker })}. ${t('You will see it here when it is finished.')}` : to ? t('{name} is picking a worker.', { name: to.name }) : t('You will see it here when the worker reports it finished.')}</p>
              <div className="acts">
                <button className="primary" onClick={() => setOpen('work')}><Check /> {t('It is finished#repair')}</button>
                {!to && <PassOn data={data} repairs={[r]} again />}
                <button className="quiet" onClick={() => setOpen('assign')}>{t('Set who and when')}</button>
                {!r.worker && <button className="quiet" onClick={() => updateRepair(r.id, { status: 'new' })}>{t('Not passed on after all')}</button>}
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
