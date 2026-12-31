import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { LIVE, finishWork, useSession } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { relative, showDay, today } from '@/lib/dates';
import { addressLine, isStuck, unitName, callLink } from '@/lib/logic';
import { BuildingName } from '@/ui/BuildingName';
import { t } from '@/lib/language';
import { AddWorker, SendJob, WorkerList, WorkerPicker, phoneOf, toldText } from '@/ui/Assign';
import { Back, Dialog } from '@/ui/bits';
import { WorkForm } from '@/ui/forms';
import { LanguageSwitch } from '@/ui/LanguageSwitch';
import { Logo } from '@/ui/Logo';
import { ManagerSpeech, managerLanguages, showProblem, useManagerWords } from '@/ui/managerWords';
import { Photos } from '@/ui/Photos';
import { toast } from '@/ui/toast';
import { Speech, languages, useLanguage } from '@/ui/words';
import { SignOut } from './People';
import { KeepOnPhone } from '@/ui/KeepOnPhone';

/** Everything the person who sends out the workers sees: the jobs, who does each, and how to send it. */
export function DispatchApp({ data, route }: { data: Data; route: string }) {
  const { me } = useSession();
  const name = me?.name ?? data.dispatchers?.[0]?.name ?? '';
  const [language] = useLanguage();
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
      ) : <Jobs data={data} name={name} />}
    </ManagerSpeech.Provider></Speech.Provider>
  );
}

const isLate = (r: Repair) => (r.scheduledOn !== null && r.scheduledOn < today()) || isStuck(r);
/** Lower needs him sooner: a worker who can't finish, then late, then not sent, then the rest by visit day. */
const rank = (r: Repair) => (r.stuck ? 0 : isLate(r) ? 1 : r.toldOn ? 3 : 2);

function Jobs({ data, name }: { data: Data; name: string }) {
  const m = useManagerWords();
  /** Jobs handled in this visit stay where they are, so nothing jumps away under a finger. */
  const [handled, setHandled] = useState<string[]>([]);
  const open = data.repairs.filter((r) => r.status === 'scheduled')
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.reportedOn.localeCompare(b.reportedOn));
  const isNew = (r: Repair) => !r.worker || handled.includes(r.id);
  const fresh = open.filter(isNew);
  const left = open.filter((r) => !r.worker).length;
  const given = open.filter((r) => !isNew(r)).sort((a, b) => rank(a) - rank(b) || (a.scheduledOn ?? '9999').localeCompare(b.scheduledOn ?? '9999'));
  const unsent = open.filter((r) => r.worker && !r.toldOn).length;
  const summary = [left && t(left === 1 ? '{n} job needs a worker.' : '{n} jobs need a worker.', { n: left }), unsent && t(unsent === 1 ? '{n} job not sent yet.' : '{n} jobs not sent yet.', { n: unsent })].filter(Boolean).join(' ');
  const finished = data.repairs.filter((r) => r.status === 'review');
  return (
    <main className="phone">
      <section className="hello">
        <h1>{t('Hi {name}', { name: name.split(' ')[0] })}</h1>
        <p>{summary || (open.length ? t('Every job is with a worker.') : t('No jobs right now.'))}</p>
      </section>
      <div className="acts tools"><AddWorker /><a className="button quiet" href="#workers">{t('See all workers')}</a></div>
      {fresh.length > 0 && <><h2>{t('Pick a worker')}</h2>{fresh.map((r) => <JobCard key={r.id} data={data} repair={r} fresh onPicked={() => setHandled((ids) => [...ids, r.id])} />)}</>}
      {given.length > 0 && <><h2>{t('With a worker')}</h2>{given.map((r) => <JobCard key={r.id} data={data} repair={r} />)}</>}
      {!open.length && <p className="empty">{t('New jobs from the office show up here.')}</p>}
      {finished.length > 0 && (
        <details className="fold done-jobs">
          <summary><b>{t('Finished, the office is checking')}</b><span className="num">{finished.length}</span></summary>
          <ul className="rows">{finished.map((r) => <li key={r.id}><div><span className="grow"><b>{showProblem(m, r.title)}</b><small><BuildingName building={data.buildings.find((b) => b.id === r.buildingId)} />, {unitName(data, r.unitId)}. {r.worker}</small></span></div></li>)}</ul>
        </details>
      )}
      <KeepOnPhone />
    </main>
  );
}

function JobCard({ data, repair: r, fresh = false, onPicked }: { data: Data; repair: Repair; fresh?: boolean; onPicked?: () => void }) {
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
    <article className={`card job ${r.worker && r.toldOn ? '' : 'waiting'}`}>
      <div>
        <h3>{title}</h3>
        <small><BuildingName building={b} />, {unitName(data, r.unitId)}{addressLine(b) && `, ${addressLine(b)}`}</small>
        <p className="tags">{r.urgent && <span className="tag urgent">{t('Urgent')}</span>}{r.stuck ? <span className="tag urgent">{t('Can’t finish')}</span> : late && <span className="tag urgent">{t('Late')}</span>}{r.worker && <span className={`tag ${r.toldOn ? 'yes' : 'review'}`}>{toldText(r)}</span>}<small>{r.scheduledOn ? t('Visit {day}', { day: showDay(r.scheduledOn, false) }) : t('Reported {when}', { when: relative(r.reportedOn) })}</small></p>
      </div>
      {r.stuck && <p className="note back-note"><b>{r.worker ? t('{who} can’t finish yet', { who: r.worker }) : t('The worker can’t finish yet')}</b><br />{r.stuck}</p>}
      {open ? (
        <>
          {last && <p className="facts">{t('Last time')}: {[last.worker, showDay(last.on, false), last.workDone].filter(Boolean).join(', ')}</p>}
          {r.sentBack && <p><b>{t('Still wrong')}:</b> {r.sentBack}</p>}
          {r.details && <p>{r.details}</p>}
          <Photos photos={r.photos} />
          {unit?.tenant && <p>{t('Tenant')}: {unit.tenant}{unit.phone ? <>, <a href={callLink(unit.phone)}><Phone className="inline-icon" />{unit.phone}</a></> : `, ${t('no phone on file')}`}</p>}
          {!unit?.phone && manager && <p>{t('Manager')}: {manager.name}, <a href={callLink(manager.phone ?? '')}><Phone className="inline-icon" />{manager.phone}</a></p>}
          <WorkerPicker data={data} repair={r} onPicked={onPicked} />
          {r.worker && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
          {r.worker && <div className="acts more"><button className="quiet" onClick={() => setReporting(true)}>{t('It is finished')}</button>{!fresh && <button className="quiet" onClick={() => setOpen(false)}>{t('Close')}</button>}</div>}
        </>
      ) : (
        <div className="quick">
          {(r.stuck || late) && r.toldOn && phone && <a className="button" href={`tel:${phone}`}><Phone /> {t('Call {who}', { who: r.worker })}</a>}
          <button onClick={() => setOpen(true)}>{r.toldOn ? t('Open') : t('Send it')}</button>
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
