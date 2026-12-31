import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { LIVE, finishWork, useSession } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { plural, relative, showDay, today } from '@/lib/dates';
import { addressLine, isStuck, unitName } from '@/lib/logic';
import { AddWorker, SendJob, WorkerList, WorkerPicker, toldText } from '@/ui/Assign';
import { Back, Dialog } from '@/ui/bits';
import { WorkForm } from '@/ui/forms';
import { Logo } from '@/ui/Logo';
import { Photos } from '@/ui/Photos';
import { toast } from '@/ui/toast';
import { SignOut } from './People';
import { KeepOnPhone } from '@/ui/KeepOnPhone';

/** Everything the person who sends out the workers sees: the jobs, who does each, and how to send it. */
export function DispatchApp({ data, route }: { data: Data; route: string }) {
  const { me } = useSession();
  const name = me?.name ?? data.dispatchers?.[0]?.name ?? '';
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  return (
    <>
      <header className="top"><a className="logo" href="#home"><Logo /> StateWide</a><span>{name}{LIVE && <SignOut />}</span></header>
      {route === 'workers' ? (
        <main className="phone">
          <Back href="home">Your jobs</Back>
          <div className="title"><h1>Workers</h1><AddWorker /></div>
          <WorkerList data={data} />
        </main>
      ) : <Jobs data={data} name={name} />}
    </>
  );
}

function Jobs({ data, name }: { data: Data; name: string }) {
  /** Jobs handled in this visit stay where they are, so nothing jumps away under a finger. */
  const [handled, setHandled] = useState<string[]>([]);
  const open = data.repairs.filter((r) => r.status === 'scheduled')
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.reportedOn.localeCompare(b.reportedOn));
  const isNew = (r: Repair) => !r.worker || handled.includes(r.id);
  const fresh = open.filter(isNew);
  const left = open.filter((r) => !r.worker).length;
  const given = open.filter((r) => !isNew(r)).sort((a, b) => Number(Boolean(a.toldOn)) - Number(Boolean(b.toldOn)));
  const finished = data.repairs.filter((r) => r.status === 'review');
  return (
    <main className="phone">
      <section className="hello">
        <h1>Hi {name.split(' ')[0]}</h1>
        <p>{left ? `${plural(left, 'job')} ${left === 1 ? 'needs' : 'need'} a worker.` : 'Every job has a worker.'}</p>
      </section>
      <div className="acts tools"><AddWorker /><a className="button quiet" href="#workers">See all workers</a></div>
      {fresh.length > 0 && <><h2>Pick a worker</h2>{fresh.map((r) => <JobCard key={r.id} data={data} repair={r} fresh onPicked={() => setHandled((ids) => [...ids, r.id])} />)}</>}
      {given.length > 0 && <><h2>With a worker</h2>{given.map((r) => <JobCard key={r.id} data={data} repair={r} />)}</>}
      {!open.length && <p className="empty">New jobs from the office show up here.</p>}
      {finished.length > 0 && (
        <details className="fold done-jobs">
          <summary><b>Finished, the office is checking</b><span className="num">{finished.length}</span></summary>
          <ul className="rows">{finished.map((r) => <li key={r.id}><div><span className="grow"><b>{r.title}</b><small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. {r.worker}</small></span></div></li>)}</ul>
        </details>
      )}
      <KeepOnPhone />
    </main>
  );
}

function JobCard({ data, repair: r, fresh = false, onPicked }: { data: Data; repair: Repair; fresh?: boolean; onPicked?: () => void }) {
  const [open, setOpen] = useState(fresh);
  const [reporting, setReporting] = useState(false);
  const b = data.buildings.find((x) => x.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  const manager = data.managers.find((m) => m.phone && m.buildingIds.includes(r.buildingId));
  const last = r.earlier?.[r.earlier.length - 1];
  const late = (r.scheduledOn !== null && r.scheduledOn < today()) || isStuck(r);
  return (
    <article className={`card job ${r.worker ? '' : 'waiting'}`}>
      <div>
        <h3>{r.title}</h3>
        <small>{b.name}, {unitName(data, r.unitId)}{addressLine(b) && <><br />{addressLine(b)}</>}</small>
        <p className="tags">{r.urgent && <span className="tag urgent">Urgent</span>}{r.stuck ? <span className="tag urgent">Can’t finish</span> : late && <span className="tag urgent">Late</span>}{r.worker && <span className={`tag ${r.toldOn ? 'yes' : 'review'}`}>{toldText(r)}</span>}<small>{r.scheduledOn ? `Visit ${showDay(r.scheduledOn, false)}` : `Reported ${relative(r.reportedOn)}`}</small></p>
      </div>
      {r.stuck && <p className="note back-note"><b>{r.worker || 'The worker'} can’t finish yet</b><br />{r.stuck}</p>}
      {open ? (
        <>
          {last && <p className="facts">Last time: {[last.worker, showDay(last.on, false), last.workDone].filter(Boolean).join(', ')}</p>}
          {r.sentBack && <p><b>Still wrong:</b> {r.sentBack}</p>}
          {r.details && <p>{r.details}</p>}
          <Photos photos={r.photos} />
          {unit?.tenant && <p>Tenant: {unit.tenant}{unit.phone ? <>, <a href={`tel:${unit.phone}`}><Phone className="inline-icon" />{unit.phone}</a></> : ', no phone on file'}</p>}
          {!unit?.phone && manager && <p>Manager: {manager.name}, <a href={`tel:${manager.phone}`}><Phone className="inline-icon" />{manager.phone}</a></p>}
          <WorkerPicker data={data} repair={r} onPicked={onPicked} />
          {r.worker && <SendJob key={`${r.worker}${r.workerPhone}`} data={data} repair={r} />}
          {r.worker && <div className="acts more"><button className="quiet" onClick={() => setReporting(true)}>It is finished</button>{!fresh && <button className="quiet" onClick={() => setOpen(false)}>Close</button>}</div>}
        </>
      ) : <button onClick={() => setOpen(true)}>{r.toldOn ? 'Open' : 'Send it'}</button>}
      {reporting && (
        <Dialog title={`Finished: ${r.title}`} onClose={() => setReporting(false)}>
          <p className="facts">Fill this in when the worker told you instead of using the link.</p>
          <WorkForm repair={r} submit="Send to the office" onSend={async (work, photos, was) => {
            const ok = await finishWork(r.id, work, photos, was);
            if (ok) { setReporting(false); toast('Sent to the office'); }
            return ok;
          }} />
        </Dialog>
      )}
    </article>
  );
}
