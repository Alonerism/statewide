import { useEffect, useState, type ReactNode } from 'react';
import { Mail, MessageSquare, Phone } from 'lucide-react';
import { LIVE, assignWorker, createJobLink, deleteWorker, markTold, saveWorker, updateRepair } from '@/data/store';
import type { Data, Repair, Worker } from '@/data/types';
import { plural, relative, showDay } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { t } from '@/lib/language';
import { unitName, workersOf } from '@/lib/logic';
import { BuildingName } from '@/ui/BuildingName';
import { DeleteButton, Dialog, Field, Form } from './bits';
import { showProblem, useManagerWords } from './managerWords';
import { messageFor } from './PassOn';
import { toast } from './toast';
import './dispatch.css';

const OTHER = 'other';

/** The ones used most come first. */
function sorted(data: Data): Worker[] {
  const order = workersOf(data);
  return [...(data.workers ?? [])].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}

/** Digits only, for a call or a text. A number typed for this one job wins over the list. */
export const phoneOf = (data: Data, r: Repair) => (r.workerPhone || data.workers?.find((w) => w.name === r.worker)?.phone || '').replace(/[^\d+]/g, '');

const jobsOf = (data: Data, name: string) => data.repairs.filter((r) => r.status === 'scheduled' && r.worker === name);

/** Choosing a name saves it at once. "Someone else" asks for a name and a phone number. */
export function WorkerPicker({ data, repair: r, onPicked }: { data: Data; repair: Repair; onPicked?: () => void }) {
  const workers = sorted(data);
  const listed = workers.find((w) => w.name === r.worker);
  const [other, setOther] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [keep, setKeep] = useState(false);
  const give = (them: Pick<Worker, 'name' | 'phone'>) => {
    assignWorker(r, them.name, them.phone, r.scheduledOn);
    setOther(false);
    onPicked?.();
  };
  return (
    <>
      <div className="two picker">
        <Field label={t('Who does it?')} value={other ? OTHER : listed?.id ?? (r.worker ? 'now' : '')} onChange={(v) => {
          if (v === OTHER) return setOther(true);
          setOther(false);
          const them = workers.find((x) => x.id === v);
          if (them) give(them);
        }} options={[
          ...(r.worker ? [] : [{ value: '', label: t('Choose a worker') }]),
          ...(r.worker && !listed ? [{ value: 'now', label: r.worker }] : []),
          ...workers.map((x) => ({ value: x.id, label: `${x.name}${x.name !== r.worker && jobsOf(data, x.name).length ? ` (${t('has {n}', { n: jobsOf(data, x.name).length })})` : ''}` })),
          { value: OTHER, label: t('Someone else…') },
        ]} />
        {r.worker && !other && (
          <Field label={t('Visit day')} type="date" value={r.scheduledOn ?? ''} onChange={(on) => {
            assignWorker(r, r.worker, r.workerPhone ?? '', on || null);
            if (on && r.toldOn) toast(t('{who} doesn’t know the new day yet. Send it again.', { who: r.worker }));
          }} />
        )}
      </div>
      {other && (
        <Form submit={t('Give them the job')} aside={<button type="button" className="quiet" onClick={() => setOther(false)}>{t('Cancel')}</button>} onSubmit={() => {
          const them = { name: name.trim(), phone: phone.trim() };
          if (keep) saveWorker({ ...them, email: '' });
          give(them);
        }}>
          <div className="two">
            <Field label={t('Name')} required value={name} onChange={setName} autoFocus />
            <Field label={t('Phone number')} type="tel" required value={phone} onChange={setPhone} />
          </div>
          <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t('Add them to the list for next time')}</label>
        </Form>
      )}
    </>
  );
}

/** Every way to reach the worker carries the same job link, so the job is tracked however it was sent. */
export function SendJob({ data, repair: r }: { data: Data; repair: Repair }) {
  const [link, setLink] = useState('');
  const [wrong, setWrong] = useState('');
  useEffect(() => {
    createJobLink(r.id).then(setLink, (e: Error) => setWrong(e.message));
  }, [r.id, r.worker]);
  const worker = data.workers?.find((w) => w.name === r.worker);
  const phone = phoneOf(data, r);
  /** A call can go unanswered, so it only counts once the worker was reached. */
  const [calling, setCalling] = useState(false);
  const told = () => {
    setCalling(false);
    if (r.toldOn) return;
    markTold(r.id);
    toast(t('Marked as sent to {who}', { who: r.worker }), () => updateRepair(r.id, { toldOn: null }));
  };
  if (wrong) return <p role="alert" className="bad">{wrong}</p>;
  if (!link) return <p className="facts">{t('Getting the link…')}</p>;
  const text = messageFor(data, r, link);
  const body = encodeURIComponent(text);
  // Only workers who like email have an address on the list, so it goes first for them.
  const byEmail = Boolean(worker?.email);
  const look = (first: boolean) => `button ${first && !r.toldOn ? 'primary' : ''}`;
  const textIt = phone && <a className={look(!byEmail)} href={`sms:${phone}?&body=${body}`} onClick={told}><MessageSquare /> {byEmail ? t('Text') : r.toldOn ? t('Text again') : t('Text it to {who}', { who: r.worker })}</a>;
  return (
    <div className="send" role="group" aria-label={t('Send it to {who}', { who: r.worker })}>
      {byEmail && <a className={look(true)} href={`mailto:${worker!.email}?subject=${encodeURIComponent(titleShown(r.title))}&body=${body}`} onClick={told}><Mail /> {r.toldOn ? t('Email again') : t('Email it to {who}', { who: r.worker })}</a>}
      {textIt}
      {phone && <a className="button" href={`tel:${phone}`} onClick={() => { if (!r.toldOn) setCalling(true); }}><Phone /> {t('Call')}</a>}
      {calling && !r.toldOn && (
        <div className="reached" role="status">
          <b>{t('Did you reach {who}?', { who: r.worker })}</b>
          <div><button onClick={told}>{t('Yes')}</button><button onClick={() => setCalling(false)}>{t('No answer')}</button></div>
        </div>
      )}
      <div className="links">
        <a href={LIVE ? link : `#job-${r.id}`} target={LIVE ? '_blank' : undefined} rel="noreferrer">{t('See what {who} gets', { who: r.worker })}</a>
        <button className="link" onClick={() => void navigator.clipboard.writeText(text).then(() => { toast(t('Copied. Paste it anywhere.')); told(); }, () => toast(t('This browser does not allow copying')))}>{t('Copy the message')}</button>
      </div>
    </div>
  );
}

export const toldText = (r: Repair) => (r.toldOn ? t('Sent to {who} {when}', { who: r.worker, when: relative(r.toldOn) }) : t('Not sent to {who} yet', { who: r.worker }));

function WorkerForm({ worker, onClose }: { worker?: Worker; onClose: () => void }) {
  const [name, setName] = useState(worker?.name ?? '');
  const [phone, setPhone] = useState(worker?.phone ?? '');
  const [email, setEmail] = useState(worker?.email ?? '');
  return (
    <Dialog title={worker ? t('Edit {who}', { who: worker.name }) : t('Add a worker')} onClose={onClose}>
      <Form submit={worker ? t('Save changes') : t('Add worker')} aside={worker && <DeleteButton what="worker" onDelete={() => { deleteWorker(worker.id); onClose(); }} />}
        onSubmit={() => { saveWorker({ id: worker?.id, name: name.trim(), phone: phone.trim(), email: email.trim() }); onClose(); toast(worker ? t('Saved') : t('{who} is on the list', { who: name.trim() })); }}>
        <Field label={t('Name or company')} required value={name} onChange={setName} autoFocus />
        <Field label={t('Phone number')} type="tel" required={!email.trim()} value={phone} onChange={setPhone} />
        <Field label={t('Email')} type="email" value={email} onChange={setEmail} hint={t('Only if they like to get jobs by email.')} />
      </Form>
    </Dialog>
  );
}

export function AddWorker() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>{t('Add a worker')}</button>{open && <WorkerForm onClose={() => setOpen(false)} />}</>;
}

/** All of a worker's unsent jobs in one text, each with its own link. */
function SendAll({ data, worker, jobs }: { data: Data; worker: Worker; jobs: Repair[] }) {
  const [links, setLinks] = useState<string[]>([]);
  const [wrong, setWrong] = useState('');
  const ids = jobs.map((r) => r.id).join();
  useEffect(() => {
    setLinks([]);
    Promise.all(ids.split(',').map(createJobLink)).then(setLinks, (e: Error) => setWrong(e.message));
  }, [ids]);
  if (wrong) return <p role="alert" className="bad">{wrong}</p>;
  if (links.length !== jobs.length) return <p className="facts">{t('Getting the links…')}</p>;
  const body = encodeURIComponent(jobs.map((r, i) => messageFor(data, r, links[i])).join('\n\n'));
  const told = () => {
    jobs.forEach((r) => markTold(r.id));
    toast(t('{n} jobs marked as sent to {who}', { n: jobs.length, who: worker.name }), () => jobs.forEach((r) => updateRepair(r.id, { toldOn: null })));
  };
  const phone = worker.phone.replace(/[^\d+]/g, '');
  const Button = ({ href, children }: { href: string; children: ReactNode }) => <a className="button" href={href} onClick={told}>{children}</a>;
  return (
    <div className="acts">
      {worker.email && <Button href={`mailto:${worker.email}?subject=${encodeURIComponent(plural(jobs.length, 'job'))}&body=${body}`}><Mail /> {t('Email the {n} not sent yet', { n: jobs.length })}</Button>}
      {phone && <Button href={`sms:${phone}?&body=${body}`}><MessageSquare /> {worker.email ? t('Text them') : t('Text the {n} not sent yet', { n: jobs.length })}</Button>}
    </div>
  );
}

export function WorkerList({ data }: { data: Data }) {
  const m = useManagerWords();
  const [open, setOpen] = useState('');
  const [editing, setEditing] = useState<Worker | null>(null);
  const list = [...(data.workers ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      {!list.length && <p className="empty">{t('Nobody is on the list yet.')}</p>}
      <ul className="rows">
        {list.map((x) => {
          const jobs = jobsOf(data, x.name);
          const unsent = jobs.filter((r) => !r.toldOn);
          const shown = open === x.id && jobs.length > 0;
          return (
            <li key={x.id}>
              <div>
                <span className="grow"><b>{x.name}</b><small>{[x.phone, x.email].filter(Boolean).join('. ')}</small></span>
                {jobs.length > 0 && <button aria-expanded={shown} onClick={() => setOpen(shown ? '' : x.id)}>{plural(jobs.length, 'job')}</button>}
                <button className="quiet" aria-label={t('Edit {who}', { who: x.name })} onClick={() => setEditing(x)}>{t('Edit')}</button>
              </div>
              {shown && (
                <section className="has">
                  {unsent.length > 1 && <SendAll data={data} worker={x} jobs={unsent} />}
                  <ul>{jobs.map((r) => <li key={r.id}><b>{showProblem(m, r.title)}</b><small><BuildingName building={data.buildings.find((b) => b.id === r.buildingId)} />, {unitName(data, r.unitId)}. {r.scheduledOn && `${t('Visit {day}', { day: showDay(r.scheduledOn, false) })}. `}{r.toldOn ? t('Sent {when}', { when: relative(r.toldOn) }) : t('Not sent yet')}</small></li>)}</ul>
                </section>
              )}
            </li>
          );
        })}
      </ul>
      {editing && <WorkerForm worker={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
