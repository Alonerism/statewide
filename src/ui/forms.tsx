import { useState } from 'react';
import { addRepair, approveRepair, deletePolicy, deleteReminder, hasHistory, saveBuilding, savePolicy, saveReminder, saveUnit, updateRepair } from '@/data/store';
import type { Building, Data, Photo, Policy, Reminder, Repair, Unit } from '@/data/types';
import { addMonths, today } from '@/lib/dates';
import { PhotoInput } from './Photos';
import { byLabel, renewalDraft, workersOf } from '@/lib/logic';
import { go } from '@/lib/route';
import { DeleteButton, Dialog, Field, Form } from './bits';

type Close = { onClose: () => void };
const num = (s: string) => (s.trim() === '' ? null : Number(s));

export function RepairForm({ data, buildingId, unitId, onClose }: Close & { data: Data; buildingId?: string; unitId?: string }) {
  const [building, setBuilding] = useState(buildingId ?? '');
  const [unit, setUnit] = useState(unitId ?? '');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [past, setPast] = useState(false);
  const [on, setOn] = useState(today());
  const [worker, setWorker] = useState('');
  const [cost, setCost] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const units = data.units.filter((u) => u.buildingId === building).sort(byLabel);

  const save = () => {
    const id = addRepair({
      buildingId: building, unitId: unit || null, title: title.trim(), details: past ? '' : details.trim(),
      urgent: !past && urgent, status: past ? 'done' : 'new', worker: past ? worker.trim() : '', scheduledOn: null,
      reportedOn: past ? on : today(), doneOn: past ? on : null, workDone: past ? details.trim() : '', cost: past ? num(cost) : null, reportedBy: 'Office', photos,
    });
    onClose();
    if (!past) go(`repair-${id}`);
  };

  return (
    <Dialog title={past ? 'Add a past repair' : 'New repair'} onClose={onClose}>
      <Form onSubmit={save} submit={past ? 'Add to history' : 'Save repair'}>
        <div className="chips" role="group" aria-label="When">
          <button type="button" aria-pressed={!past} onClick={() => setPast(false)}>Needs fixing</button>
          <button type="button" aria-pressed={past} onClick={() => setPast(true)}>Already done</button>
        </div>
        <div className="two">
          <Field label="Building" required value={building} onChange={(v) => { setBuilding(v); setUnit(''); }}
            options={[{ value: '', label: 'Choose' }, ...data.buildings.map((b) => ({ value: b.id, label: b.name }))]} />
          <Field label="Where" value={unit} onChange={setUnit}
            options={[{ value: '', label: 'Whole building' }, ...units.map((u) => ({ value: u.id, label: `Apt ${u.label}` }))]} />
        </div>
        <Field label={past ? 'What was it?' : 'What is wrong?'} required value={title} onChange={setTitle} autoFocus />
        <Field label={past ? 'What was done' : 'Details'} rows={3} value={details} onChange={setDetails} />
        <PhotoInput photos={photos} onChange={setPhotos} />
        {past ? (
          <div className="three">
            <Field label="Date done" type="date" required value={on} onChange={setOn} />
            <Field label="Done by" value={worker} onChange={setWorker} suggestions={workersOf(data)} />
            <Field label="Cost" type="number" value={cost} onChange={setCost} />
          </div>
        ) : (
          <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgent, needs someone today</label>
        )}
      </Form>
    </Dialog>
  );
}

export function FinishForm({ data, repair, onClose }: Close & { data: Data; repair: Repair }) {
  const [workDone, setWorkDone] = useState('');
  const [worker, setWorker] = useState(repair.worker);
  const [cost, setCost] = useState('');
  const [on, setOn] = useState(today());
  return (
    <Dialog title="It is fixed" onClose={onClose}>
      <Form submit="Close the repair" onSubmit={() => {
        updateRepair(repair.id, { status: 'done', workDone: workDone.trim(), worker: worker.trim(), cost: num(cost), doneOn: on });
        onClose();
      }}>
        <Field label="What was done?" rows={3} required value={workDone} onChange={setWorkDone} autoFocus />
        <div className="three">
          <Field label="Date done" type="date" required value={on} onChange={setOn} />
          <Field label="Done by" value={worker} onChange={setWorker} suggestions={workersOf(data)} />
          <Field label="Cost" type="number" value={cost} onChange={setCost} />
        </div>
      </Form>
    </Dialog>
  );
}

export function ApproveForm({ repair, onClose }: Close & { repair: Repair }) {
  const [cost, setCost] = useState('');
  return (
    <Dialog title="OK this repair" onClose={onClose}>
      <Form submit="OK, close it" onSubmit={() => { approveRepair(repair.id, num(cost)); onClose(); }}>
        <p>This closes the repair and moves it to the history.</p>
        <Field label="Cost" type="number" value={cost} onChange={setCost} autoFocus />
      </Form>
    </Dialog>
  );
}

export function BuildingForm({ data, building, onClose }: Close & { data: Data; building?: Building }) {
  const mine = data.units.filter((u) => u.buildingId === building?.id).sort(byLabel);
  const [name, setName] = useState(building?.name ?? '');
  const [code, setCode] = useState(building?.code ?? '');
  const [address, setAddress] = useState(building?.address ?? '');
  const [notes, setNotes] = useState(building?.notes ?? '');
  const [text, setText] = useState(mine.map((u) => u.label).join(', '));
  const labels = [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
  const gone = mine.filter((u) => !labels.includes(u.label));
  const kept = gone.filter((u) => hasHistory(u.id));
  const lost = gone.filter((u) => !hasHistory(u.id));
  const hint = [
    `${labels.length} apartments.`,
    lost.length ? `Will be removed: ${lost.map((u) => u.label).join(', ')}.` : '',
    kept.length ? `${kept.map((u) => u.label).join(', ')} will stay, because repairs are recorded there.` : '',
  ].join(' ');
  return (
    <Dialog title={building ? 'Edit building' : 'Add a building'} onClose={onClose}>
      <Form submit={building ? 'Save changes' : 'Add building'} onSubmit={() => {
        const id = saveBuilding({
          id: building?.id, name: name.trim(), code: code.trim(), address: address.trim(), notes: notes.trim(),
          color: building?.color ?? data.buildings.length,
        }, labels);
        onClose();
        if (!building) go(`building-${id}`);
      }}>
        <div className="two">
          <Field label="Name" required value={name} onChange={setName} autoFocus />
          <Field label="Building number" value={code} onChange={setCode} />
        </div>
        <Field label="Address" required value={address} onChange={setAddress} />
        <Field label="Apartments" required rows={3} value={text} onChange={setText} hint={`Separate with commas or spaces, such as 1A, 1B, 2A. ${hint}`} />
        <Field label="Good to know" rows={2} value={notes} onChange={setNotes} hint="Shutoffs, keys, codes for the office." />
      </Form>
    </Dialog>
  );
}

export function UnitForm({ unit, onClose }: Close & { unit: Unit }) {
  const [tenant, setTenant] = useState(unit.tenant);
  const [phone, setPhone] = useState(unit.phone);
  const [notes, setNotes] = useState(unit.notes);
  const [rent, setRent] = useState(unit.rent?.toString() ?? '');
  const [lease, setLease] = useState(unit.leaseEndsOn ?? '');
  return (
    <Dialog title={`Apartment ${unit.label}`} onClose={onClose}>
      <Form submit="Save changes" onSubmit={() => {
        saveUnit({ ...unit, tenant: tenant.trim(), phone: phone.trim(), notes: notes.trim(), rent: num(rent), leaseEndsOn: lease || null });
        onClose();
      }}>
        <div className="two">
          <Field label="Tenant" value={tenant} onChange={setTenant} hint="Leave empty if vacant." autoFocus />
          <Field label="Phone" type="tel" value={phone} onChange={setPhone} />
          <Field label="Monthly rent" type="number" value={rent} onChange={setRent} />
          <Field label="Lease ends" type="date" value={lease} onChange={setLease} />
        </div>
        <Field label="Notes" rows={3} value={notes} onChange={setNotes} />
      </Form>
    </Dialog>
  );
}

const kinds = ['Property', 'Liability', 'Earthquake', 'Flood', 'Umbrella', 'Workers compensation'];

/** Adds, edits or renews a policy. Renewing keeps the old one in the history. */
export function PolicyForm({ buildingId, policy, renew, onClose }: Close & { buildingId: string; policy?: Policy; renew?: Policy }) {
  const start = policy ?? (renew ? renewalDraft(renew) : null);
  const [kind, setKind] = useState(start?.kind ?? 'Property');
  const [company, setCompany] = useState(start?.company ?? '');
  const [policyNumber, setPolicyNumber] = useState(start?.policyNumber ?? '');
  const [contact, setContact] = useState(start?.contact ?? '');
  const [premium, setPremium] = useState(start?.premium?.toString() ?? '');
  const [limit, setLimit] = useState(start?.limit?.toString() ?? '');
  const [deductible, setDeductible] = useState(start?.deductible?.toString() ?? '');
  const [startsOn, setStartsOn] = useState(start?.startsOn ?? today());
  const [endsOn, setEndsOn] = useState(start?.endsOn ?? addMonths(today(), 12));
  return (
    <Dialog title={renew ? `Renew ${renew.kind.toLowerCase()} insurance` : policy ? 'Edit policy' : 'Add a policy'} onClose={onClose}>
      <Form submit={renew ? 'Save renewal' : policy ? 'Save changes' : 'Add policy'}
        aside={policy && <DeleteButton what="policy" onDelete={() => { deletePolicy(policy.id); onClose(); }} />}
        onSubmit={() => {
          savePolicy({
            id: policy?.id, buildingId, kind: kind.trim(), company: company.trim(), policyNumber: policyNumber.trim(), contact: contact.trim(),
            premium: num(premium), limit: num(limit), deductible: num(deductible), startsOn, endsOn, renewedById: policy?.renewedById ?? null,
          }, renew?.id);
          onClose();
        }}>
        <div className="two">
          <Field label="Type" required value={kind} onChange={setKind} suggestions={kinds} />
          <Field label="Insurance company" required value={company} onChange={setCompany} autoFocus={!start} />
          <Field label="Policy number" value={policyNumber} onChange={setPolicyNumber} />
          <Field label="Agent" value={contact} onChange={setContact} hint="Name and phone." />
        </div>
        <div className="three">
          <Field label="Starts" type="date" required value={startsOn} onChange={setStartsOn} />
          <Field label="Ends" type="date" required min={startsOn} value={endsOn} onChange={setEndsOn} />
          <Field label="Yearly cost" type="number" value={premium} onChange={setPremium} />
        </div>
        <div className="two">
          <Field label="Pays up to" type="number" value={limit} onChange={setLimit} />
          <Field label="Deductible" type="number" value={deductible} onChange={setDeductible} />
        </div>
      </Form>
    </Dialog>
  );
}

export function ReminderForm({ buildingId, reminder, onClose }: Close & { buildingId: string; reminder?: Reminder }) {
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [dueOn, setDueOn] = useState(reminder?.dueOn ?? today());
  const [every, setEvery] = useState(String(reminder ? reminder.everyMonths ?? '' : 12));
  return (
    <Dialog title={reminder ? 'Edit date' : 'Add a date to remember'} onClose={onClose}>
      <Form submit={reminder ? 'Save changes' : 'Add date'}
        aside={reminder && <DeleteButton what="date" onDelete={() => { deleteReminder(reminder.id); onClose(); }} />}
        onSubmit={() => {
          saveReminder({
            id: reminder?.id, buildingId, title: title.trim(), dueOn, everyMonths: every ? Number(every) : null,
            doneOn: reminder?.doneOn ?? [], closed: false,
          });
          onClose();
        }}>
        <Field label="What is due?" required value={title} onChange={setTitle} hint="Such as an elevator inspection or a permit." autoFocus />
        <div className="two">
          <Field label="Due" type="date" required value={dueOn} onChange={setDueOn} />
          <Field label="Repeats" value={every} onChange={setEvery} options={[
            { value: '', label: 'Once' }, { value: '1', label: 'Every month' }, { value: '3', label: 'Every 3 months' },
            { value: '6', label: 'Every 6 months' }, { value: '12', label: 'Every year' }, { value: '24', label: 'Every 2 years' }, { value: '60', label: 'Every 5 years' },
          ]} />
        </div>
      </Form>
    </Dialog>
  );
}
