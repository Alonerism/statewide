import { useEffect, useState } from 'react';
import { Copy, Mail, MessageSquare, Phone } from 'lucide-react';
import { LIVE, assignWorker, createJobLink, deleteWorker, markTold, saveWorker } from '@/data/store';
import type { Data, Repair, Worker } from '@/data/types';
import { relative } from '@/lib/dates';
import { workersOf } from '@/lib/logic';
import { DeleteButton, Dialog, Field, Form } from './bits';
import { messageFor } from './PassOn';
import { toast } from './toast';

const OTHER = 'other';

/** The ones used most come first. */
function sorted(data: Data): Worker[] {
  const order = workersOf(data);
  return [...(data.workers ?? [])].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}

/** Choosing a name saves it at once. "Someone else" asks for a name and a phone number. */
export function WorkerPicker({ data, repair: r, onPicked }: { data: Data; repair: Repair; onPicked?: () => void }) {
  const workers = sorted(data);
  const listed = workers.find((w) => w.name === r.worker);
  const [other, setOther] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [keep, setKeep] = useState(false);
  const give = (w: Pick<Worker, 'name' | 'phone'>) => {
    assignWorker(r, w.name, w.phone, r.scheduledOn);
    setOther(false);
    onPicked?.();
  };
  return (
    <>
      <div className="two picker">
        <Field label="Who does it?" value={other ? OTHER : listed?.id ?? (r.worker ? 'now' : '')} onChange={(v) => {
          if (v === OTHER) return setOther(true);
          setOther(false);
          const w = workers.find((x) => x.id === v);
          if (w) give(w);
        }} options={[
          ...(r.worker ? [] : [{ value: '', label: 'Choose a worker' }]),
          ...(r.worker && !listed ? [{ value: 'now', label: r.worker }] : []),
          ...workers.map((w) => ({ value: w.id, label: w.name })),
          { value: OTHER, label: 'Someone else…' },
        ]} />
        {r.worker && !other && (
          <Field label="Visit day" type="date" value={r.scheduledOn ?? ''} onChange={(on) => assignWorker(r, r.worker, r.workerPhone ?? '', on || null)} />
        )}
      </div>
      {other && (
        <Form submit="Give them the job" aside={<button type="button" className="quiet" onClick={() => setOther(false)}>Cancel</button>} onSubmit={() => {
          const w = { name: name.trim(), phone: phone.trim() };
          if (keep) saveWorker({ ...w, email: '' });
          give(w);
        }}>
          <div className="two">
            <Field label="Name" required value={name} onChange={setName} autoFocus />
            <Field label="Phone number" type="tel" required value={phone} onChange={setPhone} />
          </div>
          <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Add them to the list for next time</label>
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
  const phone = (r.workerPhone || worker?.phone || '').replace(/[^\d+]/g, '');
  const told = () => markTold(r.id);
  if (wrong) return <p role="alert" className="bad">{wrong}</p>;
  if (!link) return <p className="facts">Getting the link…</p>;
  const text = messageFor(data, r, link);
  const body = encodeURIComponent(text);
  return (
    <div className="send" role="group" aria-label={`Send it to ${r.worker}`}>
      {phone && <a className="button" href={`sms:${phone}?&body=${body}`} onClick={told}><MessageSquare /> Text</a>}
      {worker?.email && <a className="button" href={`mailto:${worker.email}?subject=${encodeURIComponent(r.title)}&body=${body}`} onClick={told}><Mail /> Email</a>}
      {phone && <a className="button" href={`tel:${phone}`} onClick={told}><Phone /> Call</a>}
      <button onClick={() => void navigator.clipboard.writeText(text).then(() => { told(); toast('Copied. Paste it anywhere.'); }, () => toast('This browser does not allow copying'))}><Copy /> Copy</button>
      <a className="see" href={LIVE ? link : `#job-${r.id}`} target={LIVE ? '_blank' : undefined} rel="noreferrer">See the page {r.worker} gets</a>
    </div>
  );
}

export const toldText = (r: Repair) => (r.toldOn ? `Sent to ${r.worker} ${relative(r.toldOn)}` : `Not sent to ${r.worker} yet`);

function WorkerForm({ worker, onClose }: { worker?: Worker; onClose: () => void }) {
  const [name, setName] = useState(worker?.name ?? '');
  const [phone, setPhone] = useState(worker?.phone ?? '');
  const [email, setEmail] = useState(worker?.email ?? '');
  return (
    <Dialog title={worker ? `Edit ${worker.name}` : 'Add a worker'} onClose={onClose}>
      <Form submit={worker ? 'Save changes' : 'Add worker'} aside={worker && <DeleteButton what="worker" onDelete={() => { deleteWorker(worker.id); onClose(); }} />}
        onSubmit={() => { saveWorker({ id: worker?.id, name: name.trim(), phone: phone.trim(), email: email.trim() }); onClose(); toast(worker ? 'Saved' : `${name.trim()} is on the list`); }}>
        <Field label="Name or company" required value={name} onChange={setName} autoFocus />
        <Field label="Phone number" type="tel" required={!email.trim()} value={phone} onChange={setPhone} />
        <Field label="Email" type="email" value={email} onChange={setEmail} hint="Only if they like to get jobs by email." />
      </Form>
    </Dialog>
  );
}

export function AddWorker() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>Add a worker</button>{open && <WorkerForm onClose={() => setOpen(false)} />}</>;
}

export function WorkerList({ data }: { data: Data }) {
  const [editing, setEditing] = useState<Worker | null>(null);
  const list = [...(data.workers ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const jobs = (w: Worker) => data.repairs.filter((r) => r.status === 'scheduled' && r.worker === w.name).length;
  return (
    <>
      {!list.length && <p className="empty">Nobody is on the list yet.</p>}
      <ul className="rows">
        {list.map((w) => (
          <li key={w.id}><div>
            <span className="grow"><b>{w.name}</b><small>{[w.phone, w.email, jobs(w) > 0 && `${jobs(w)} open`].filter(Boolean).join('. ')}</small></span>
            <button className="quiet" aria-label={`Edit ${w.name}`} onClick={() => setEditing(w)}>Edit</button>
          </div></li>
        ))}
      </ul>
      {editing && <WorkerForm worker={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
