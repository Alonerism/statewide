import { useState } from 'react';
import { updateRepair } from '@/data/store';
import type { Data, Repair, Unit } from '@/data/types';
import { money, plural, showDay } from '@/lib/dates';
import { byLabel } from '@/lib/logic';
import { Dialog, Field, Form } from './bits';
import { toast } from './toast';

/** Tries that did not fix it, so no worker, cost or hour disappears when the next one reports. */
export function EarlierVisits({ repair: r }: { repair: Repair }) {
  if (!r.earlier?.length) return null;
  return (
    <>
      <h2>Earlier visits</h2>
      <ul className="rows">
        {r.earlier.map((v, i) => (
          <li key={i}><div>
            <time dateTime={v.on}>{showDay(v.on, false)}</time>
            <span className="grow">{v.workDone || 'No report'}<small>{[v.worker, v.cost !== null && money(v.cost), v.hours !== null && plural(v.hours, 'hour'), v.why && `still wrong: ${v.why}`].filter(Boolean).join(', ')}</small></span>
          </div></li>
        ))}
      </ul>
    </>
  );
}

/** Only when someone else lives there by now. */
export function TenantThen({ repair: r, unit }: { repair: Repair; unit?: Unit }) {
  if (!r.tenant || !unit || r.tenant === unit.tenant) return null;
  return <p className="report">Sent in when {r.tenant} lived here.</p>;
}

/** A request for the wrong apartment moves with its photos and notes. */
export function CorrectRepair({ data, repair }: { data: Data; repair: Repair }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="quiet" onClick={() => setOpen(true)}>Wrong apartment or title?</button>
      {open && <CorrectForm data={data} repair={repair} onClose={() => setOpen(false)} />}
    </>
  );
}

function CorrectForm({ data, repair, onClose }: { data: Data; repair: Repair; onClose: () => void }) {
  const [was] = useState(repair);
  const [building, setBuilding] = useState(repair.buildingId);
  const [unit, setUnit] = useState(repair.unitId ?? '');
  const [title, setTitle] = useState(repair.title);
  const [details, setDetails] = useState(repair.details);
  const units = data.units.filter((u) => u.buildingId === building).sort(byLabel);
  return (
    <Dialog title="Correct this repair" onClose={onClose}>
      <Form submit="Save changes" onSubmit={() => {
        if (updateRepair(repair.id, { buildingId: building, unitId: unit || null, title: title.trim(), details: details.trim() }, was)) { onClose(); toast('Saved'); }
      }}>
        <div className="two">
          <Field label="Building" required value={building} onChange={(v) => { setBuilding(v); setUnit(''); }} options={data.buildings.map((b) => ({ value: b.id, label: b.name }))} />
          <Field label="Where" value={unit} onChange={setUnit} options={[{ value: '', label: 'Whole building' }, ...units.map((u) => ({ value: u.id, label: `Apt ${u.label}` }))]} />
        </div>
        <Field label="What is wrong?" required maxLength={80} value={title} onChange={setTitle} />
        <Field label="Details" rows={3} value={details} onChange={setDetails} />
      </Form>
    </Dialog>
  );
}
