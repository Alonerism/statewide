import { useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { addNote, addPhotos, deleteRepair, sendBack, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { daysBetween, money, plural, relative, showDay } from '@/lib/dates';
import { unitName, workersOf } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back, DeleteButton, Field, Form, Status } from '@/ui/bits';
import { PhotoInput, Photos } from '@/ui/Photos';
import { ApproveForm, FinishForm, RepairForm } from '@/ui/forms';

export function Repairs({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const [building, setBuilding] = useState('');
  const [worker, setWorker] = useState('');
  const open = data.repairs.filter((r) => r.status !== 'done' && (!building || r.buildingId === building) && (!worker || r.worker === worker));
  const oldest = (a: Repair, b: Repair) => a.reportedOn.localeCompare(b.reportedOn);
  const groups: [string, Repair[]][] = [
    ['Finished, needs your OK', open.filter((r) => r.status === 'review').sort(oldest)],
    ['Urgent', open.filter((r) => r.urgent && r.status !== 'review').sort(oldest)],
    ['Nobody assigned', open.filter((r) => !r.urgent && r.status === 'new').sort(oldest)],
    ['Assigned', open.filter((r) => !r.urgent && r.status === 'scheduled').sort((a, b) => (a.scheduledOn ?? '9').localeCompare(b.scheduledOn ?? '9'))],
  ];
  return (
    <main className="narrow">
      <div className="title">
        <h1>Open repairs</h1>
        <button className="primary" onClick={() => setAdding(true)}><Plus /> New repair</button>
      </div>
      <div className="two">
        <Field label="Building" value={building} onChange={setBuilding} options={[{ value: '', label: 'All buildings' }, ...data.buildings.map((b) => ({ value: b.id, label: b.name }))]} />
        <Field label="Worker" value={worker} onChange={setWorker} options={[{ value: '', label: 'Everyone' }, ...workersOf(data).map((w) => ({ value: w, label: w }))]} />
      </div>
      {!open.length && <p className="empty">No open repairs here.</p>}
      {groups.filter(([, list]) => list.length).map(([name, list]) => (
        <section className="year" key={name}>
          <h3>{name}<small>{list.length}</small></h3>
          <ul className="rows">
            {list.map((r) => (
              <li key={r.id}>
                <a href={`#repair-${r.id}`}>
                  <span className="grow">
                    <b>{r.title}</b>
                    <small>{data.buildings.find((b) => b.id === r.buildingId)?.name}, {unitName(data, r.unitId)}. {r.worker ? `${r.worker}. ` : ''}Reported {relative(r.reportedOn)}</small>
                  </span>
                  <Status repair={r} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {adding && <RepairForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}

function CopyForWorker({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setState('copied'), () => setState('failed'))}>
        {state === 'copied' ? <Check /> : <Copy />} {state === 'copied' ? 'Copied' : 'Copy message for worker'}
      </button>
      {state === 'failed' && <textarea readOnly rows={6} value={text} aria-label="Message for worker" onFocus={(e) => e.target.select()} />}
    </>
  );
}

export function RepairPage({ data, repair: r }: { data: Data; repair: Repair }) {
  const [finishing, setFinishing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  const where = unitName(data, r.unitId);
  const before = data.repairs.filter((x) => x.id !== r.id && x.unitId === r.unitId && x.buildingId === r.buildingId && x.status === 'done').sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const message = [
    `${r.urgent ? 'URGENT: ' : ''}${r.title}`,
    `${building.name}, ${building.address}, ${where}`,
    r.details,
    r.scheduledOn && `Visit: ${showDay(r.scheduledOn)}`,
    unit?.tenant && `Tenant: ${unit.tenant}${unit.phone ? `, ${unit.phone}` : ''}`,
  ].filter(Boolean).join('\n');

  const assign = (change: Partial<Repair>) => {
    const next = { ...r, ...change };
    updateRepair(r.id, { ...change, status: next.worker || next.scheduledOn ? 'scheduled' : 'new' });
  };

  return (
    <main className="narrow">
      <Back href={unit ? `unit-${unit.id}` : `building-${building.id}`}>{unit ? `${building.name}, apt ${unit.label}` : building.name}</Back>
      <div className="title">
        <h1>{r.title}</h1>
        {r.status === 'done'
          ? <button onClick={() => updateRepair(r.id, { status: r.worker || r.scheduledOn ? 'scheduled' : 'new', doneOn: null })}>Reopen</button>
          : r.status !== 'review' && <button className="primary" onClick={() => setFinishing(true)}><Check /> Mark as done</button>}
      </div>
      <p className="facts"><Status repair={r} /> Work order {r.number}. {where}. Sent by {r.reportedBy} {relative(r.reportedOn)}, {showDay(r.reportedOn)}.</p>
      {r.details && <p className="report">{r.details}</p>}
      <Photos photos={r.photos} />

      {r.status === 'review' && (
        <div className="card review">
          <h2>Finished. Is it OK?</h2>
          <p>{r.workDone}</p>
          {reason === null ? (
            <div className="acts">
              <button className="primary" onClick={() => setApproving(true)}><Check /> OK, close it</button>
              <button onClick={() => setReason('')}>Send back</button>
            </div>
          ) : (
            <Form submit="Send back" onSubmit={() => { sendBack(r.id, reason.trim()); setReason(null); }} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>Cancel</button>}>
              <Field label="What still needs work?" required value={reason} onChange={setReason} autoFocus />
            </Form>
          )}
        </div>
      )}

      {r.status === 'done' ? (
        <dl className="card">
          <div><dt>Finished</dt><dd>{showDay(r.doneOn!)}, {plural(Math.max(0, daysBetween(r.reportedOn, r.doneOn!)), 'day')} after it was reported</dd></div>
          <div><dt>Done by</dt><dd>{r.worker || 'Not recorded'}</dd></div>
          <div><dt>Cost</dt><dd>{r.cost === null ? 'Not recorded' : money(r.cost)}</dd></div>
          {r.workDone && <p>{r.workDone}</p>}
        </dl>
      ) : r.status !== 'review' && (
        <div className="card">
          <div className="two">
            <Field label="Worker" value={r.worker} onChange={(worker) => assign({ worker })} suggestions={workersOf(data)} />
            <Field label="Visit date" type="date" value={r.scheduledOn ?? ''} onChange={(v) => assign({ scheduledOn: v || null })} />
          </div>
          <label className="check"><input type="checkbox" checked={r.urgent} onChange={(e) => updateRepair(r.id, { urgent: e.target.checked })} /> Urgent</label>
          {unit?.tenant && <p>Tenant: {unit.tenant}{unit.phone && <>, <a href={`tel:${unit.phone}`}>{unit.phone}</a></>}</p>}
          <CopyForWorker key={message} text={message} />
        </div>
      )}

      {r.status !== 'done' && <PhotoInput photos={[]} onChange={(p) => addPhotos(r.id, p)} />}

      <h2>Notes</h2>
      {r.notes.length > 0 && (
        <ul className="rows">{r.notes.map((n) => <li key={n.id}><div><time dateTime={n.on}>{showDay(n.on, false)}</time><span className="grow">{n.text}</span></div></li>)}</ul>
      )}
      <Form submit="Add note" onSubmit={() => { if (note.trim()) addNote(r.id, note.trim()); setNote(''); }}>
        <Field label="New note" value={note} onChange={setNote} required />
      </Form>

      {before.length > 0 && (
        <>
          <h2>{unit ? 'Fixed before in this apartment' : 'Fixed before in this building'}</h2>
          <ul className="rows">
            {before.slice(0, 5).map((x) => (
              <li key={x.id}><a href={`#repair-${x.id}`}><time dateTime={x.doneOn!}>{showDay(x.doneOn!)}</time><span className="grow"><b>{x.title}</b><small>{x.workDone}</small></span></a></li>
            ))}
          </ul>
        </>
      )}
      <p className="end"><DeleteButton what="repair" onDelete={() => { go(unit ? `unit-${unit.id}` : `building-${building.id}`); deleteRepair(r.id); }} /></p>
      {approving && <ApproveForm repair={r} onClose={() => setApproving(false)} />}
      {finishing && <FinishForm data={data} repair={r} onClose={() => setFinishing(false)} />}
    </main>
  );
}
