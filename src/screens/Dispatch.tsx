import { useEffect, useState, type ReactNode } from 'react';
import { Phone, Users, X } from 'lucide-react';
import { LIVE, finishWork, updateRepair, useSession } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { daysBetween, relative, showDay, today } from '@/lib/dates';
import { addressLine, isPutAway, isStuck, unitName, callLink } from '@/lib/logic';
import { BuildingName } from '@/ui/BuildingName';
import { t } from '@/lib/language';
import { AddWorker, SendJob, WorkerList, WorkerPicker, phoneOf, SentLine } from '@/ui/Assign';
import { Back, Dialog } from '@/ui/bits';
import { WorkForm } from '@/ui/forms';
import { KindIcon } from '@/ui/kind';
import { LanguageSwitch } from '@/ui/LanguageSwitch';
import { Logo } from '@/ui/Logo';
import { ManagerSpeech, managerLanguages, showProblem, useManagerWords } from '@/ui/managerWords';
import { Photos } from '@/ui/Photos';
import { toast } from '@/ui/toast';
import { Speech, languages, useLanguage } from '@/ui/words';
import { SignOut } from './People';
import { KeepOnPhone } from '@/ui/KeepOnPhone';

type Tab = 'home' | 'progress' | 'closed';

/** Everything the person who sends out the workers sees: the jobs, who does each, and how to send it. */
export function DispatchApp({ data, route }: { data: Data; route: string }) {
  const { me } = useSession();
  const name = me?.name ?? data.dispatchers?.[0]?.name ?? '';
  const [language] = useLanguage();
  const tab: Tab = route === 'progress' || route === 'closed' ? route : 'home';
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  return (
    <Speech.Provider value={languages[language]}><ManagerSpeech.Provider value={managerLanguages[language]}>
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span><span className="words"><LanguageSwitch /></span>{LIVE && <SignOut out={t('Sign out')} busy={t('Saving…')} />}</span></header>
      {route === 'workers' ? (
        <main className="phone">
          <Back href="home">{t('Your jobs')}</Back>
          <div className="title"><h1>{t('Workers')}</h1><AddWorker /></div>
          <WorkerList data={data} />
        </main>
      ) : <Jobs key={tab} data={data} name={name} tab={tab} />}
    </ManagerSpeech.Provider></Speech.Provider>
  );
}

const isLate = (r: Repair) => (r.scheduledOn !== null && r.scheduledOn < today()) || isStuck(r);
/** He has to do something: pick a worker, send the job, or find out why the worker can't finish. */
const needsHim = (r: Repair) => !r.worker || !r.toldOn || Boolean(r.stuck);
const CLOSED_DAYS = 30;

const putAway = (r: Repair) => {
  updateRepair(r.id, { putAwayOn: today() });
  toast(t('Put away. You find it under Closed.'), () => updateRepair(r.id, { putAwayOn: null }));
};

function Jobs({ data, name, tab }: { data: Data; name: string; tab: Tab }) {
  const jobs = data.repairs.filter((r) => r.status === 'scheduled' && !isPutAway(r))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.reportedOn.localeCompare(b.reportedOn));
  /** What was open when he came to this tab stays where it is, so nothing jumps away under a finger. */
  const [here] = useState(() => jobs.filter(needsHim).map((r) => r.id));
  const waiting = jobs.filter(needsHim);
  const open = jobs.filter((r) => needsHim(r) || here.includes(r.id));
  const going = jobs.filter((r) => !needsHim(r)).sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || (a.scheduledOn ?? '9999').localeCompare(b.scheduledOn ?? '9999'));
  const away = data.repairs.filter(isPutAway);
  const checking = data.repairs.filter((r) => r.status === 'review').sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''));
  const closed = data.repairs.filter((r) => r.status === 'done' && r.worker && r.doneOn && daysBetween(r.doneOn, today()) <= CLOSED_DAYS).sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const late = going.filter(isLate).length;
  const count = (n: number, one: string, many: string) => n > 0 && t(n === 1 ? one : many, { n });
  const summary = [
    count(waiting.filter((r) => !r.worker).length, '{n} job needs a worker.', '{n} jobs need a worker.'), count(waiting.filter((r) => r.worker && !r.toldOn).length, '{n} job not sent yet.', '{n} jobs not sent yet.'),
    count(waiting.filter((r) => r.stuck).length, '{n} worker can’t finish.', '{n} workers can’t finish.'), count(late, '{n} job is late.', '{n} jobs are late.'),
  ].filter(Boolean).join(' ');
  const tabs: [Tab, string, number, string][] = [['home', t('Open#jobs'), waiting.length, 'hot'], ['progress', t('In progress'), going.length, ''], ['closed', t('Closed#jobs'), checking.length + closed.length + away.length, '']];
  const row = (r: Repair, more: string, action?: ReactNode) => <ClosedJob key={r.id} data={data} repair={r} more={more} action={action} />;
  return (
    <main className="phone">
      <Greeting name={name.split(' ')[0]} lit={waiting.length}>{summary || (jobs.length ? t('Every job is with a worker.') : t('No jobs right now.'))}</Greeting>
      <div className="worker-tools"><AddWorker /><a className="button" href="#workers"><Users /> {t('See all workers')}</a></div>
      <nav className="job-tabs" aria-label={t('Your jobs')}>
        {tabs.map(([id, label, n, hot]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label} {n > 0 && <span className={hot}>{n}</span>}</a>)}
      </nav>
      {tab === 'home' && (open.length ? open.map((r) => <JobCard key={r.id} data={data} repair={r} fresh />) : <p className="empty">{t('New jobs from the office show up here.')}</p>)}
      {tab === 'progress' && (going.length ? going.map((r) => <JobCard key={r.id} data={data} repair={r} />) : <p className="empty">{t('No worker has a job right now.')}</p>)}
      {tab === 'closed' && (
        <>
          {away.length > 0 && <><h2>{t('Put away by you')}</h2><p className="facts">{t('The office still has these.')}</p><ul className="rows">{away.map((r) => row(r, r.worker, <button onClick={() => updateRepair(r.id, { putAwayOn: null })}>{t('Bring back')}</button>))}</ul></>}
          {checking.length > 0 && <><h2>{t('Finished, the office is checking')}</h2><ul className="rows">{checking.map((r) => row(r, [r.worker, r.finishedOn && relative(r.finishedOn)].filter(Boolean).join(', ')))}</ul></>}
          {closed.length > 0 && <><h2>{t('Closed in the last 30 days')}</h2><ul className="rows">{closed.map((r) => row(r, `${r.worker}, ${showDay(r.doneOn!, false)}`))}</ul></>}
          {!away.length && !checking.length && !closed.length && <p className="empty">{t('Finished jobs show up here.')}</p>}
        </>
      )}
      <KeepOnPhone />
    </main>
  );
}

/** Each lit window is a job that waits for him. */
function Greeting({ name, lit, children }: { name: string; lit: number; children: ReactNode }) {
  const hour = new Date().getHours();
  const [language] = useLanguage();
  const day = new Date().toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    <section className="hello greet">
      <small>{day}</small>
      <h1>{t(hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')}, {name}</h1>
      <p>{children}</p>
      <svg className="greet-street" viewBox="0 0 560 74" preserveAspectRatio="xMidYMax slice" aria-hidden>
        {HOUSES.map(([x, w, h]) => <rect key={x} className="house" x={x} y={74 - h} width={w} height={h + 4} rx="3" />)}
        {PANES.map(([x, y], i) => <rect key={`${x}-${y}`} className={LIT.indexOf(i) < lit && LIT.includes(i) ? 'pane lit' : 'pane'} x={x} y={y} width="8" height="9" rx="1.5" />)}
      </svg>
    </section>
  );
}
/** x, width and height of each house on the street, and the windows that fit in it. */
const HOUSES = [[0, 62, 40], [68, 44, 58], [118, 76, 34], [200, 48, 66], [254, 62, 46], [322, 44, 60], [372, 80, 36], [458, 46, 54], [510, 50, 42]];
const PANES = HOUSES.flatMap(([x, w, h]) => {
  const across = Math.floor((w - 8) / 16);
  const start = x + (w - across * 16 + 8) / 2;
  return Array.from({ length: Math.floor((h - 8) / 16) }, (_, row) => Array.from({ length: across }, (_, i) => [start + i * 16, 74 - h + 9 + row * 16])).flat();
});
/** The windows light up here and there, and first in the middle, which every phone shows. */
const LIT = PANES.map((_, i) => i).sort((a, b) => ((a * 7) % 11) - ((b * 7) % 11) || a - b).sort((a, b) => Number(Math.abs(PANES[a][0] - 280) > 150) - Number(Math.abs(PANES[b][0] - 280) > 150));

function ClosedJob({ data, repair: r, more, action }: { data: Data; repair: Repair; more: string; action?: ReactNode }) {
  return (
    <li><div>
      <KindIcon title={r.title} type={r.type} />
      <span className="grow"><b>{showProblem(useManagerWords(), r.title)}</b><small><BuildingName building={data.buildings.find((b) => b.id === r.buildingId)} />, {unitName(data, r.unitId)}{more && `. ${more}`}</small></span>
      {action}
    </div></li>
  );
}

function JobCard({ data, repair: r, fresh = false }: { data: Data; repair: Repair; fresh?: boolean }) {
  const title = showProblem(useManagerWords(), r.title);
  const [open, setOpen] = useState(fresh);
  const [reporting, setReporting] = useState(false);
  const b = data.buildings.find((x) => x.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  const manager = data.managers.find((m) => m.phone && m.buildingIds.includes(r.buildingId));
  const last = r.earlier?.[r.earlier.length - 1];
  const late = isLate(r);
  const phone = phoneOf(data, r);
  return (
    <article className="card job">
      <div className="job-top">
        <KindIcon title={r.title} type={r.type} />
        <div>
          <h3>{title}</h3>
          <small><BuildingName building={b} />, {unitName(data, r.unitId)}{addressLine(b) && `, ${addressLine(b)}`}</small>
        </div>
        <button type="button" className="icon" aria-label={t('Put away: {title}', { title })} onClick={() => putAway(r)}><X /></button>
      </div>
      <p className="tags">{r.urgent && <span className="tag urgent">{t('Urgent')}</span>}{r.stuck ? <span className="tag urgent">{t('Can’t finish')}</span> : late && <span className="tag urgent">{t('Late')}</span>}<small>{r.scheduledOn ? t('Visit {day}', { day: showDay(r.scheduledOn, false) }) : t('Reported {when}', { when: relative(r.reportedOn) })}</small>{!open && r.worker && <SentLine repair={r} />}</p>
      {r.stuck && <p className="note back-note"><b>{r.worker ? t('{who} can’t finish yet', { who: r.worker }) : t('The worker can’t finish yet')}</b><br />{r.stuck}</p>}
      {open ? (
        <>
          {last && <p className="facts">{t('Last time')}: {[last.worker, showDay(last.on, false), last.workDone].filter(Boolean).join(', ')}</p>}
          {r.sentBack && <p><b>{t('Still wrong')}:</b> {r.sentBack}</p>}
          {r.details && <p>{r.details}</p>}
          <Photos photos={r.photos} />
          {unit?.tenant && <p>{t('Tenant')}: {unit.tenant}{unit.phone ? <>, <a href={callLink(unit.phone)}><Phone className="inline-icon" />{unit.phone}</a></> : `, ${t('no phone on file')}`}</p>}
          {!unit?.phone && manager && <p>{t('Manager')}: {manager.name}, <a href={callLink(manager.phone ?? '')}><Phone className="inline-icon" />{manager.phone}</a></p>}
          <WorkerPicker data={data} repair={r} />
          {r.worker && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
          {r.worker && <div className="acts more"><button className="quiet" onClick={() => setReporting(true)}>{t('It is finished')}</button>{!fresh && <button className="quiet" onClick={() => setOpen(false)}>{t('Close')}</button>}</div>}
        </>
      ) : (
        <div className="quick">
          {(r.stuck || late) && r.toldOn && phone && <a className="button" href={`tel:${phone}`}><Phone /> {t('Call {who}', { who: r.worker })}</a>}
          <button onClick={() => setOpen(true)}>{t('Open')}</button>
        </div>
      )}
      {reporting && (
        <Dialog title={t('Finished: {title}', { title })} onClose={() => setReporting(false)}>
          <p className="facts">{t('Fill this in when the worker told you instead of using the link.')}</p>
          <WorkForm repair={r} submit={t('Send to the office')} onSend={async (work, photos, was) => {
            const ok = await finishWork(r.id, work, photos, was);
            if (ok) { setReporting(false); toast(t('Sent to the office')); }
            return ok;
          }} />
        </Dialog>
      )}
    </article>
  );
}
