import { useState, type ReactNode } from 'react';
import { LIVE, addRepair, deleteReminder, finishReminder, hasHistory, newId, saveBuilding, saveReminder, saveUnit, updateRepair, type Work } from '@/data/store';
import type { Building, Data, Photo, Reminder, Repair, Unit } from '@/data/types';
import { money, plural, showDay, today, yearOf } from '@/lib/dates';
import { PhotoInput } from './Photos';
import { codeName, byLabel, byName, nextDue, parseUnits, unitName, workersOf } from '@/lib/logic';
import { go } from '@/lib/route';
import { toast } from './toast';
import { OpenHere } from './OpenHere';
import { forget, useKept } from './useKept';
import { useWords } from './words';
import './materials.css';
import { DeleteButton, Dialog, Field, Form, num } from './bits';
import { t } from '@/lib/language';

type Close = { onClose: () => void };
const noPhotos: Photo[] = [];

/** A slip of the finger is easy to miss, and it would spoil every total. */
function Unusual({ cost, hours = null }: { cost: number | null; hours?: number | null }) {
  if ((cost ?? 0) <= 5000 && (hours ?? 0) <= 24) return null;
  return <p className="bad" role="status">{t('Please check: {amounts}. Save it if that is right.', { amounts: [(cost ?? 0) > 5000 && t('{cost} in material', { cost: money(cost!) }), (hours ?? 0) > 24 && plural(hours!, 'hour')].filter(Boolean).join(', ') })}</p>;
}

/** The place has to be chosen, so nothing lands on the whole building by accident. */
const WHOLE = 'whole';

export function RepairForm({ data, buildingId, unitId, history = false, start, onClose }: Close & { data: Data; buildingId?: string; unitId?: string | null; history?: boolean; /** Filled in already, to look over. */ start?: { title: string; details: string; urgent: boolean } }) {
  const [repairId, setRepairId] = useState(newId);
  const [building, setBuilding] = useState(buildingId ?? '');
  const [unit, setUnit] = useState(unitId === null ? WHOLE : unitId ?? '');
  const [who, setWho] = useState('');
  const [again, setAgain] = useState(false);
  const [added, setAdded] = useState('');
  const [title, setTitle] = useState(start?.title ?? '');
  const [details, setDetails] = useState(start?.details ?? '');
  const [urgent, setUrgent] = useState(start?.urgent ?? false);
  const [past, setPast] = useState(history);
  const [on, setOn] = useState('');
  const [worker, setWorker] = useState('');
  const [cost, setCost] = useState('');
  const [hours, setHours] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const units = data.units.filter((u) => u.buildingId === building).sort(byLabel);
  const chosen = units.find((u) => u.id === unit);
  // While someone is on the phone, their name is quicker than two long lists.
  const words = who.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? data.units.flatMap((u) => {
    const b = data.buildings.find((x) => x.id === u.buildingId);
    const all = `${u.tenant} ${b?.code} ${b?.name} ${b?.address} apt ${u.label}`.toLowerCase();
    return b && words.every((w) => all.includes(w)) ? [{ u, b }] : [];
  }).slice(0, 5) : [];

  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setFailed(false);
    const id = await addRepair({
      id: repairId, buildingId: building, unitId: unit === WHOLE ? null : unit, title: title.trim(), details: past ? '' : details.trim(),
      urgent: !past && urgent, status: past ? 'done' : 'new', worker: past ? worker.trim() : '', scheduledOn: null,
      reportedOn: past ? on : today(), doneOn: past ? on : null, workDone: past ? details.trim() : '', cost: past ? num(cost) : null, hours: past ? num(hours) : null, reportedBy: 'Office', photos,
    });
    if (!id) return setFailed(true);
    const place = t('Added to {place}, {year}', { place: [data.buildings.find((b) => b.id === building)?.name, chosen && unitName(data, chosen.id)].filter(Boolean).join(', '), year: yearOf(on || today()) });
    if (past && again) {
      // The building, day and worker stay, because old papers come in piles. The apartment is asked for again.
      setUnit(unitId === null ? WHOLE : unitId ?? '');
      setRepairId(newId());
      setTitle('');
      setDetails('');
      setCost('');
      setHours('');
      setPhotos([]);
      return setAdded(`${title.trim()}: ${place[0].toLowerCase()}${place.slice(1)}`);
    }
    onClose();
    if (past) toast(place);
    // In the middle of the weekly calls, the list has to stay on screen.
    else if (/^#check(-|$)/.test(location.hash)) toast(t('Saved. It is with the new requests.'));
    else go(`repair-${id}`);
  };

  return (
    <Dialog title={past ? t('Add a past repair') : t('New repair')} onClose={onClose}>
      <Form onSubmit={save} submit={past ? t('Add to history') : t('Save repair')} busy={busy ? t('Adding photos…') : ''}>
        {added && <p className="note" role="status">{added}</p>}
        <div className="chips" role="group" aria-label={t('When')}>
          <button type="button" aria-pressed={!past} onClick={() => setPast(false)}>{t('Needs fixing')}</button>
          <button type="button" aria-pressed={past} onClick={() => setPast(true)}>{t('Already done')}</button>
        </div>
        {!buildingId && !unitId && (
          <div className="finder">
            <Field label={t('Find the tenant or address')} value={who} onChange={setWho} autoFocus />
            {words.length > 0 && !(chosen && found.some((f) => f.u === chosen) && found.length === 1) && (
              <ul className="rows">{found.map(({ u, b }) => <li key={u.id}><button type="button" onClick={() => { setBuilding(b.id); setUnit(u.id); setWho(''); }}><b>{u.tenant || t('Vacant')}</b><small>{t('{building}, apt {label}', { building: codeName(b), label: u.label })}</small></button></li>)}{!found.length && <li className="empty">{t('Nobody found. Pick the building below.')}</li>}</ul>
            )}
          </div>
        )}
        <div className="two">
          <Field label={t('Building')} required value={building} onChange={(v) => { setBuilding(v); setUnit(''); }}
            options={[{ value: '', label: t('Choose') }, ...[...data.buildings].sort(byName).map((b) => ({ value: b.id, label: codeName(b) }))]} />
          <Field label={t('Where')} required value={unit} onChange={setUnit}
            options={[{ value: '', label: t('Choose') }, { value: WHOLE, label: t('Whole building') }, ...units.map((u) => ({ value: u.id, label: t('Apt {label}', { label: u.label }) }))]} />
        </div>
        {chosen && <p className="facts">{t('Tenant: {name}', { name: [chosen.tenant || t('Vacant'), chosen.phone].filter(Boolean).join(', ') })}</p>}
        {!past && unit && <OpenHere data={data} buildingId={building} unitId={unit === WHOLE ? null : unit} />}
        <Field label={past ? t('What was it?') : t('What is wrong?')} required maxLength={80} value={title} onChange={setTitle} autoFocus={Boolean(buildingId || unitId)} />
        <Field label={past ? t('What was done') : t('Details')} rows={3} value={details} onChange={setDetails} />
        <PhotoInput photos={photos} onChange={setPhotos} onBusy={setBusy} />
        {past ? (
          <>
            <div className="two">
              <Field label={t('Date done')} type="date" required min="1950-01-01" max={today()} value={on} onChange={setOn} />
              <Field label={t('Done by')} value={worker} onChange={setWorker} suggestions={workersOf(data)} />
              <Field label={t('Material ($)')} type="number" value={cost} onChange={setCost} />
              <Field label={t('Hours')} type="number" value={hours} onChange={setHours} />
            </div>
            <Unusual cost={num(cost)} hours={num(hours)} />
            <label className="check"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} /> {t('Add another one after this')}</label>
          </>
        ) : (
          <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> {t('Urgent, needs someone today')}</label>
        )}
        {failed && <p role="alert" className="bad">{t('Not everything was saved. What you wrote is still here. Try again, or remove a photo.')}</p>}
      </Form>
    </Dialog>
  );
}

/** What a worker reports about a finished job. The worker fills it in from the link, or the office does it for them. */
export function WorkForm({ repair, submit, store, receiptsSent = 0, suggestions, aside, onSend }: {
  repair: Pick<Repair, 'worker' | 'workDone' | 'cost' | 'hours' | 'photos'>; submit: string; store?: string; receiptsSent?: number; suggestions?: string[]; aside?: ReactNode; /** `was` is the repair as this form showed it at first. */ onSend: (work: Work, photos: Photo[], was: Partial<Repair>) => Promise<boolean>;
}) {
  const w = useWords();
  const [was] = useState<Partial<Repair>>(repair);
  const first = { worker: repair.worker, workDone: repair.workDone, cost: repair.cost?.toString() ?? '', hours: repair.hours?.toString() ?? '' };
  const keys = store ? [store, `${store}-before`, `${store}-after`, `${store}-receipts`] : ['', '', '', ''];
  const [text, setText] = useKept(keys[0], first);
  const [before, setBefore, beforeKept] = useKept(keys[1], noPhotos);
  const [after, setAfter, afterKept] = useKept(keys[2], noPhotos);
  const [receipts, setReceipts, receiptsKept] = useKept(keys[3], noPhotos);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Only the worker is asked, and only once. */
  const [asked, setAsked] = useState(false);
  /** A worker's own name is already known, so it is only a line. */
  const [naming, setNaming] = useState(!store || !repair.worker || text.worker !== repair.worker);
  const missing = text.hours.trim() ? '' : w.hours;
  /** Most managers send one along with the request. Then another one is no use. */
  const needsBefore = before.length > 0 || !repair.photos.some((p) => !p.after);
  const set = (part: Partial<typeof first>) => setText({ ...text, ...part });
  return (
    <Form submit={asked && missing ? w.sendAnyway : submit} aside={aside} busy={busy ? w.adding : ''} onSubmit={async () => {
      setFailed(false);
      if (store && !asked && missing && !repair.workDone) return setAsked(true);
      // In the sample, the kept copy makes room first. It comes back if sending fails.
      if (!LIVE && store) forget(...keys.slice(1));
      const ok = await onSend({ worker: text.worker.trim(), workDone: text.workDone.trim(), cost: num(text.cost), hours: num(text.hours) }, [...before, ...after, ...receipts], was);
      if (ok) {
        if (store) forget(...keys);
        return;
      }
      setBefore([...before]);
      setAfter([...after]);
      setReceipts([...receipts]);
      setFailed(true);
    }}>
      <div className="two pair work-photos">
        {needsBefore && <PhotoInput label={w.photoBefore} more={w.more} photos={before} onChange={setBefore} onBusy={setBusy} />}
        <PhotoInput label={w.photoAfter} more={w.more} after photos={after} onChange={setAfter} onBusy={setBusy} />
        <PhotoInput label={w.receipt} more={w.more} receipt photos={receipts} onChange={setReceipts} onBusy={setBusy} />
        {receiptsSent > 0 && <small>{w.receiptSent}</small>}
      </div>
      {store && !(beforeKept && afterKept && receiptsKept) && <p className="bad">{w.noRoom}</p>}
      <Field label={w.done} rows={3} required value={text.workDone} onChange={(workDone) => set({ workDone })} />
      <div className="two pair work-numbers">
        <Field label={w.hours} type="number" value={text.hours} onChange={(hours) => set({ hours })} wanted />
        <Field label={w.material} type="number" value={text.cost} onChange={(cost) => set({ cost })} />
      </div>
      {naming ? <Field label={w.by} required value={text.worker} onChange={(worker) => set({ worker })} suggestions={suggestions} autoFocus={Boolean(store && repair.worker)} />
        : <p className="done-by">{w.by} <b>{text.worker}</b><button type="button" className="quiet" onClick={() => { set({ worker: '' }); setNaming(true); }}>{w.notYou}</button></p>}
      {!store && <Unusual cost={num(text.cost)} hours={num(text.hours)} />}
      {asked && missing && <p role="alert" className="note"><b>{w.missing}: {missing}</b><br />{w.addOrSend}</p>}
      {failed && <p role="alert" className="bad">{w.failed}</p>}
    </Form>
  );
}

/** Corrects a repair that is closed already. */
export function FinishForm({ data, repair, onClose }: Close & { data: Data; repair: Repair }) {
  const [workDone, setWorkDone] = useState(repair.workDone);
  const [worker, setWorker] = useState(repair.worker);
  const [cost, setCost] = useState(repair.cost?.toString() ?? '');
  const [hours, setHours] = useState(repair.hours?.toString() ?? '');
  const [on, setOn] = useState(repair.doneOn ?? today());
  const [was] = useState(repair);
  return (
    <Dialog title={t('Edit this repair')} onClose={onClose}>
      <Form submit={t('Save changes')} onSubmit={() => {
        const ok = updateRepair(repair.id, { status: 'done', workDone: workDone.trim(), worker: worker.trim(), cost: num(cost), doneOn: on, hours: num(hours) }, was);
        if (ok) { onClose(); toast(t('Saved')); }
      }}>
        <Field label={t('What was done?')} rows={3} required value={workDone} onChange={setWorkDone} autoFocus />
        <div className="two">
          <Field label={t('Date done')} type="date" required max={today()} value={on} onChange={setOn} />
          <Field label={t('Done by')} value={worker} onChange={setWorker} suggestions={workersOf(data)} />
          <Field label={t('Material ($)')} type="number" value={cost} onChange={setCost} />
          <Field label={t('Hours')} type="number" value={hours} onChange={setHours} />
        </div>
        <Unusual cost={num(cost)} hours={num(hours)} />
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
  const [was] = useState(building && { ...building, units: mine.map((u) => u.label) });
  const labels = parseUnits(text, mine.map((u) => u.label));
  const gone = mine.filter((u) => !labels.includes(u.label));
  const kept = gone.filter((u) => hasHistory(u.id));
  const lost = gone.filter((u) => !hasHistory(u.id));
  const hint = [
    labels.length ? `${plural(labels.length, 'apartment')}: ${labels.length > 24 ? `${labels.slice(0, 12).join(', ')} … ${labels.slice(-3).join(', ')}` : labels.join(', ')}.` : t('Type them like 1A, 1B, 2A. A range such as 101-108 works too.'),
    lost.length ? t('Will be removed: {labels}.', { labels: lost.map((u) => u.label).join(', ') }) : '',
    kept.length ? t('{labels} will stay, because repairs are recorded there.', { labels: kept.map((u) => u.label).join(', ') }) : '',
  ].join(' ');
  return (
    <Dialog title={building ? t('Edit building') : t('Add a building')} onClose={onClose}>
      <Form submit={building ? t('Save changes') : t('Add building')} onSubmit={() => {
        const id = saveBuilding({
          id: building?.id, name: name.trim(), code: code.trim(), address: address.trim(), notes: notes.trim(),
          color: building?.color ?? data.buildings.length,
        }, labels, was);
        onClose();
        if (!building) go(`building-${id}`);
      }}>
        <div className="two">
          <Field label={t('Name')} required value={name} onChange={setName} autoFocus />
          <Field label={t('Building number')} value={code} onChange={setCode} />
        </div>
        <Field label={t('Address')} required value={address} onChange={setAddress} />
        <Field label={t('Apartments')} required rows={3} value={text} onChange={setText} hint={hint} />
        <Field label={t('Good to know')} rows={2} value={notes} onChange={setNotes} hint={t('Shutoffs, keys, codes for the office.')} />
      </Form>
    </Dialog>
  );
}

export function UnitForm({ unit, onClose }: Close & { unit: Unit }) {
  const [was] = useState(unit);
  const [tenant, setTenant] = useState(unit.tenant);
  const [phone, setPhone] = useState(unit.phone);
  const [notes, setNotes] = useState(unit.notes);
  const [rent, setRent] = useState(unit.rent?.toString() ?? '');
  const [lease, setLease] = useState(unit.leaseEndsOn ?? '');
  return (
    <Dialog title={t('Apartment {label}', { label: unit.label })} onClose={onClose}>
      <Form submit={t('Save changes')} onSubmit={() => {
        saveUnit({ ...unit, tenant: tenant.trim(), phone: phone.trim(), notes: notes.trim(), rent: num(rent), leaseEndsOn: lease || null }, was);
        onClose();
      }}>
        <div className="two">
          <Field label={t('Tenant')} value={tenant} onChange={setTenant} hint={t('Leave empty if vacant.')} autoFocus />
          <Field label={t('Phone')} type="tel" value={phone} onChange={setPhone} />
          <Field label={t('Monthly rent')} type="number" value={rent} onChange={setRent} />
          <Field label={t('Lease ends')} type="date" value={lease} onChange={setLease} />
        </div>
        <Field label={t('Notes')} rows={3} value={notes} onChange={setNotes} />
      </Form>
    </Dialog>
  );
}

export function ReminderForm({ buildingId, reminder, onClose }: Close & { buildingId: string; reminder?: Reminder }) {
  const [was] = useState(reminder);
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [dueOn, setDueOn] = useState(reminder?.dueOn ?? today());
  const [every, setEvery] = useState(String(reminder ? reminder.everyMonths ?? '' : 12));
  return (
    <Dialog title={reminder ? t('Edit date') : t('Add a date to remember')} onClose={onClose}>
      <Form submit={reminder ? t('Save changes') : t('Add date')}
        aside={reminder && <DeleteButton what="date" onDelete={() => { deleteReminder(reminder.id); onClose(); }} />}
        onSubmit={() => {
          saveReminder({
            id: reminder?.id, buildingId, title: title.trim(), dueOn, everyMonths: every ? Number(every) : null,
            doneOn: reminder?.doneOn ?? [], closed: false,
          }, was);
          onClose();
        }}>
        <Field label={t('What is due?')} required value={title} onChange={setTitle} hint={t('Such as an elevator inspection or a permit.')} autoFocus />
        <div className="two">
          <Field label={t('Due')} type="date" required value={dueOn} onChange={setDueOn} />
          <Field label={t('Repeats')} value={every} onChange={setEvery} options={[
            { value: '', label: t('Once') }, { value: '1', label: t('Every month') }, { value: '3', label: t('Every 3 months') },
            { value: '6', label: t('Every 6 months') }, { value: '12', label: t('Every year') }, { value: '24', label: t('Every 2 years') }, { value: '60', label: t('Every 5 years') },
          ]} />
        </div>
      </Form>
    </Dialog>
  );
}

/** Asks for the date, so a double click cannot skip a year. */
export function ReminderDoneForm({ reminder, onClose }: Close & { reminder: Reminder }) {
  const [on, setOn] = useState(today());
  const next = on ? nextDue(reminder, on) : null;
  return (
    <Dialog title={t('{title}: done', { title: reminder.title })} onClose={onClose}>
      <Form submit={t('Mark as done')} onSubmit={() => { finishReminder(reminder, on); onClose(); toast(next ? t('Done. Next one is due {day}', { day: showDay(next) }) : t('Done')); }}>
        <Field label={t('Done on')} type="date" required max={today()} value={on} onChange={setOn} />
        <p>{next ? t('The next one is due {day}.', { day: showDay(next) }) : t('This was a one-time date, so it moves to the history.')}</p>
      </Form>
    </Dialog>
  );
}
