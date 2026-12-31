import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowRightLeft, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { assignWorker, updateRepair } from '@/data/store';
import type { Building, Data, Day, Repair } from '@/data/types';
import { addDays, addMonths, plural, relative, sameMonth, showDay, startOfWeek, today } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { codeName, unitName } from '@/lib/logic';
import { REPAIR_TYPES, SHORT_TYPES, typeClass, typeOf, type RepairType } from '@/lib/repairTypes';
import { KindIcon } from './kind';
import { BuildingName } from './BuildingName';
import { toast } from './toast';
import { locale, t } from '@/lib/language';
import './calendar.css';

const buildingOf = (data: Data, r: Repair) => data.buildings.find((b) => b.id === r.buildingId);
/** Short enough for a small card: the code stands for the building. */
const shortPlace = (data: Data, r: Repair, b: Building | undefined = buildingOf(data, r)) => `${b?.code || b?.name}, ${unitName(data, r.unitId)}`;
const fullPlace = (data: Data, r: Repair) => `${codeName(buildingOf(data, r))}, ${unitName(data, r.unitId)}`;
const passed = (r: Repair) => r.status === 'scheduled' && r.scheduledOn !== null && r.scheduledOn < today();
const byVisit = (a: Repair, b: Repair) => (a.scheduledOn ?? '9').localeCompare(b.scheduledOn ?? '9') || Number(b.urgent) - Number(a.urgent);

/** What is dragged is kept here, because the browser only tells the drop place what it was once it is dropped. */
function useDrag() {
  const [dragged, setDragged] = useState('');
  const [over, setOver] = useState('');
  const from = useRef('');
  const card = (id: string, place: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); from.current = place; setDragged(id); },
    onDragEnd: () => { setDragged(''); setOver(''); },
  });
  const target = (place: string, onDrop: (id: string) => void) => ({
    onDragOver: (e: DragEvent) => { if (dragged && place !== from.current) { e.preventDefault(); if (over !== place) setOver(place); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(''); },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (dragged && place !== from.current) onDrop(dragged); setDragged(''); setOver(''); },
  });
  return { dragged, over, card, target };
}

const before = (r: Repair) => ({ status: r.status, worker: r.worker, workerPhone: r.workerPhone ?? '', scheduledOn: r.scheduledOn, toldOn: r.toldOn ?? null });

const TypeKey = ({ types }: { types: RepairType[] }) => <p className="type-key">{REPAIR_TYPES.filter((x) => types.includes(x.id)).map((x) => <span key={x.id} className={`type-${x.id}`}><i aria-hidden /> {t(SHORT_TYPES[x.id])}</span>)}</p>;

const SHOWN = 3;

/** A whole month of visits. Finished jobs stay on the day they were finished. */
export function VisitCalendar({ data, repairs, finished }: { data: Data; repairs: Repair[]; /** Closed ones, for the days behind us. */ finished: Repair[] }) {
  const now = today();
  const [first, setFirst] = useState<Day>(`${now.slice(0, 7)}-01`);
  const [full, setFull] = useState('');
  const { over, card, target } = useDrag();
  const start = startOfWeek(first);
  const after = addMonths(first, 1);
  const days: Day[] = [];
  for (let day = start; day < after || days.length % 7; day = addDays(day, 1)) days.push(day);
  const waiting = repairs.filter((r) => r.status === 'scheduled' || r.status === 'new').sort(byVisit);
  const done = [...repairs.filter((r) => r.status === 'review'), ...finished];
  const on = (day: Day) => [...waiting.filter((r) => r.scheduledOn === day), ...done.filter((r) => (r.finishedOn ?? r.doneOn) === day)];
  const undated = waiting.filter((r) => !r.scheduledOn);
  const month = new Date(`${first}T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  const weekday = (day: Day, weekday: 'short' | 'long' = 'short') => new Date(`${day}T12:00`).toLocaleDateString(locale(), { weekday });
  const move = (id: string, day: Day) => {
    const r = data.repairs.find((x) => x.id === id);
    if (!r || r.scheduledOn === day) return;
    const was = before(r);
    assignWorker(r, r.worker, r.workerPhone ?? '', day);
    toast(r.toldOn ? t('Visit is now {day}. {who} doesn’t know yet.', { day: showDay(day, false), who: r.worker }) : t('Visit is now {day}', { day: showDay(day, false) }), () => updateRepair(id, was));
  };
  const entry = (r: Repair): ReactNode => {
    const ready = r.status === 'review' || r.status === 'done';
    const movable = r.status === 'scheduled' && r.worker !== '';
    const state = ready ? t('Finished') : passed(r) ? t('Late') : r.urgent ? t('Urgent') : '';
    return (
      <a key={r.id} href={`#repair-${r.id}`} className={`visit ${typeClass(r)} ${ready ? 'ready' : passed(r) || r.urgent ? 'hot' : ''}`} {...(movable && card(r.id, r.scheduledOn ?? 'undated'))}
        title={[titleShown(r.title), fullPlace(data, r), r.worker, state].filter(Boolean).join('. ')}>
        <i aria-hidden>{ready && <Check />}</i>
        <span><b>{titleShown(r.title)}</b><small>{shortPlace(data, r)}{r.worker && `, ${r.worker}`}</small></span>
      </a>
    );
  };
  return (
    <div className="with-tray">
      <div className="month-calendar">
        <div className="calendar-head">
          <h2 aria-live="polite">{month}</h2>
          <button onClick={() => setFirst(`${now.slice(0, 7)}-01`)} disabled={sameMonth(first, now)}>{t('Today')}</button>
          <button className="icon" aria-label={t('Earlier month')} onClick={() => setFirst(addMonths(first, -1))}><ChevronLeft /></button>
          <button className="icon" aria-label={t('Next month')} onClick={() => setFirst(addMonths(first, 1))}><ChevronRight /></button>
        </div>
        <div className="weekdays" aria-hidden>{days.slice(0, 7).map((d) => <span key={d}>{weekday(d)}</span>)}</div>
        <div className="month-days">
          {days.map((day) => {
            const visits = on(day);
            const shown = full === day || visits.length <= SHOWN ? visits : visits.slice(0, SHOWN - 1);
            return (
              <section key={day} aria-label={`${weekday(day, 'long')}, ${showDay(day)}`} {...target(day, (id) => move(id, day))}
                className={[!sameMonth(day, first) && 'outside', day === now && 'now', over === day && 'drop', !visits.length && 'free'].filter(Boolean).join(' ')}>
                <h3><span>{weekday(day)} </span>{Number(day.slice(8))}</h3>
                {shown.map(entry)}
                {shown.length < visits.length && <button className="quiet" onClick={() => setFull(day)}>{t('{n} more', { n: visits.length - shown.length })}</button>}
                {full === day && visits.length > SHOWN && <button className="quiet" onClick={() => setFull('')}>{t('Show fewer')}</button>}
              </section>
            );
          })}
        </div>
        <TypeKey types={days.flatMap((d) => on(d).map(typeOf))} />
      </div>
      {undated.length > 0 && (
        <aside className="tray" aria-label={t('No visit date yet')}>
          <h2>{t('No visit date yet')} <small>{undated.length}</small></h2>
          <p className="facts">{t('Drag one onto a day. Jobs without a worker need one first.')}</p>
          {undated.map(entry)}
        </aside>
      )}
    </div>
  );
}

/** What each worker has on their plate. A job moves to someone else by dragging it, or with the menu on it. */
export function WorkerBoard({ data, repairs }: { data: Data; repairs: Repair[] }) {
  const { dragged, over, card, target } = useDrag();
  const waiting = repairs.filter((r) => r.status === 'new' || r.status === 'scheduled');
  const has = (name: string) => waiting.filter((r) => r.worker === name).length;
  const listed = (data.workers ?? []).map((w) => w.name);
  const names = [...new Set([...waiting.map((r) => r.worker).filter(Boolean), ...listed])].sort((a, b) => has(b) - has(a) || a.localeCompare(b));
  if (!names.length && !waiting.length) return <p className="empty">{t('No open repairs here.')}</p>;
  const when = (r: Repair) => {
    if (!r.scheduledOn) return r.worker ? t('No visit date yet') : t('Reported {when}#repair', { when: relative(r.reportedOn) });
    return passed(r) ? t('Visit was {when}', { when: relative(r.scheduledOn) }) : t('Visit {day}', { day: showDay(r.scheduledOn, false) });
  };
  const give = (id: string, name: string) => {
    const r = data.repairs.find((x) => x.id === id);
    if (!r || r.worker === name) return;
    const was = before(r);
    // Someone who is not on the list keeps the number from another of their jobs.
    const phone = data.workers?.find((w) => w.name === name)?.phone ?? waiting.find((x) => x.worker === name && x.workerPhone)?.workerPhone ?? '';
    assignWorker(r, name, phone, r.scheduledOn);
    toast(r.toldOn && r.worker ? t('Now with {who}. Send it to them, and tell {before}.', { who: name, before: r.worker }) : t('Now with {who}. Send it to them.', { who: name }), () => updateRepair(id, was));
  };
  const column = (name: string) => {
    const list = waiting.filter((r) => r.worker === name).sort(byVisit);
    return (
      <section key={name} className={`${over === `w ${name}` ? 'drop' : ''} ${name ? '' : 'nobody'} ${list.length ? '' : 'free'}`} aria-label={name || t('No worker yet')} {...(name && target(`w ${name}`, (id) => give(id, name)))}>
        <h3>{name || t('No worker yet')} <small>{list.length ? plural(list.length, 'job') : t('Free')}</small></h3>
        {list.map((r) => (
          <article key={r.id} className={`job-card kind-card ${typeClass(r)} ${dragged === r.id ? 'moving' : ''}`} {...card(r.id, `w ${name}`)}>
            <a href={`#repair-${r.id}`} draggable={false}>
              <KindIcon title={r.title} type={r.type} />
              <span className="grow"><b>{titleShown(r.title)}</b><small><BuildingName building={buildingOf(data, r)} />, {unitName(data, r.unitId)}</small></span>
            </a>
            <footer>
              <span className={passed(r) || r.urgent || r.stuck ? 'why' : ''}>{r.stuck ? t('Can’t finish') : [r.urgent && t('Urgent'), when(r)].filter(Boolean).join(', ')}{r.worker && !r.toldOn && !r.stuck && <><br /><a className="why" href={`#repair-${r.id}`}>{t('Not sent yet')}</a></>}</span>
              <label className="move"><ArrowRightLeft aria-hidden /> {name ? t('Move') : t('Give to')}
                <select aria-label={t('Give {title} to', { title: titleShown(r.title) })} value="" onChange={(e) => give(r.id, e.target.value)}>
                  <option value="" disabled>{t('Choose a worker')}</option>
                  {names.filter((n) => n !== name).map((n) => <option key={n} value={n}>{has(n) ? `${n} (${plural(has(n), 'job')})` : n}</option>)}
                </select>
              </label>
            </footer>
          </article>
        ))}
      </section>
    );
  };
  return (
    <>
      <p className="facts">{t('Drag a job to another worker, or press Move.')}</p>
      <div className="worker-sides">
        {has('') > 0 && <div className="worker-board">{column('')}</div>}
        <div className="worker-board">{names.map(column)}</div>
      </div>
    </>
  );
}
