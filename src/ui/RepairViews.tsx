import { useRef, useState, type DragEvent } from 'react';
import { CalendarX2, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { assignWorker, updateRepair } from '@/data/store';
import type { Data, Day, Repair } from '@/data/types';
import { addDays, addMonths, plural, relative, sameMonth, showDay, startOfWeek, today } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { codeName, unitName } from '@/lib/logic';
import { KindIcon } from './kind';
import { BuildingName } from './BuildingName';
import { toast } from './toast';
import { locale, say, t } from '@/lib/language';
import './calendar.css';

const buildingOf = (data: Data, r: Repair) => data.buildings.find((b) => b.id === r.buildingId);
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

/** The shade of a visit says where the job stands. What kind of repair it is, only the icon says. */
const standing = (r: Repair) => (r.status === 'done' ? 'closed' : r.status === 'review' ? 'checking' : passed(r) || r.urgent || r.stuck ? 'late' : 'open');
const STANDINGS: [ReturnType<typeof standing>, string][] = [['open', say('Open#visit')], ['late', say('Late or urgent')], ['checking', say('Finished, to check')], ['closed', say('Closed')]];

const SPANS = [['month', say('Month#span')], ['fortnight', say('2 weeks')], ['week', say('1 week')]] as const;
type Span = (typeof SPANS)[number][0];
/** What fits in a day before the rest folds up. A week shows everything. */
const ROOM: Record<Span, number> = { month: 6, fortnight: 4, week: Infinity };
/** What was looked at last, so Back from a repair finds the calendar as it was. */
let last: { span: Span; at: Day } | null = null;

/** Visits by day: a month of small marks, or two weeks or one with more about each. Finished jobs stay on the day they were finished. */
export function VisitCalendar({ data, repairs, finished }: { data: Data; repairs: Repair[]; /** Closed ones, for the days behind us. */ finished: Repair[] }) {
  const now = today();
  const [{ span, at }, setLook] = useState(() => last ?? { span: 'month' as Span, at: now });
  const look = (next: { span?: Span; at?: Day }) => setLook((last = { span, at, ...next }));
  const [undatedOpen, setUndatedOpen] = useState(false);
  const { dragged, over, card, target } = useDrag();
  const month = span === 'month';
  const first: Day = month ? `${at.slice(0, 7)}-01` : startOfWeek(at);
  const after = month ? addMonths(first, 1) : addDays(first, span === 'week' ? 7 : 14);
  const days: Day[] = [];
  for (let day = startOfWeek(first); day < after || days.length % 7; day = addDays(day, 1)) days.push(day);
  const step = (n: number) => look({ at: month ? addMonths(first, n) : addDays(first, n * (span === 'week' ? 7 : 14)) });
  const waiting = repairs.filter((r) => r.status === 'scheduled' || r.status === 'new').sort(byVisit);
  const done = [...repairs.filter((r) => r.status === 'review'), ...finished];
  const on = (day: Day) => [...waiting.filter((r) => r.scheduledOn === day), ...done.filter((r) => (r.finishedOn ?? r.doneOn) === day)];
  const undated = waiting.filter((r) => !r.scheduledOn);
  const title = month ? new Date(`${first}T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) : t('{from} to {to}', { from: showDay(first, false), to: showDay(addDays(after, -1)) });
  const weekday = (day: Day, weekday: 'short' | 'long' = 'short') => new Date(`${day}T12:00`).toLocaleDateString(locale(), { weekday });
  const move = (id: string, day: Day) => {
    const r = data.repairs.find((x) => x.id === id);
    if (!r || r.scheduledOn === day) return;
    const was = before(r);
    assignWorker(r, r.worker, r.workerPhone ?? '', day);
    toast(r.toldOn ? t('Visit is now {day}. {who} doesn’t know yet.', { day: showDay(day, false), who: r.worker }) : t('Visit is now {day}', { day: showDay(day, false) }), () => updateRepair(id, was));
  };
  const entry = (r: Repair, size: Span | 'undated') => {
    const state = standing(r);
    const b = buildingOf(data, r);
    const movable = r.status === 'scheduled' && r.worker !== '';
    const about = [titleShown(r.title), fullPlace(data, r), r.worker, t(STANDINGS.find(([id]) => id === state)![1])].filter(Boolean).join('. ');
    return (
      <a key={r.id} href={`#repair-${r.id}`} className={`visit is-${state} size-${size} ${dragged === r.id ? 'moving' : ''}`} title={about} aria-label={about} {...(movable ? card(r.id, r.scheduledOn ?? 'undated') : { draggable: false })}>
        <KindIcon title={r.title} type={r.type} />
        {size === 'month' ? <b>{b?.code || unitName(data, r.unitId)}</b> : (
          <span>
            <b>{titleShown(r.title)}</b>
            <small>{size === 'week' ? <><BuildingName building={b} /><br />{unitName(data, r.unitId)}</> : `${b?.code || b?.name}, ${unitName(data, r.unitId)}`}</small>
            {size !== 'fortnight' && <small>{r.worker || t('Needs a worker')}</small>}
          </span>
        )}
        {(state === 'closed' || state === 'checking') && <Check className="tick" aria-hidden />}
      </a>
    );
  };
  return (
    <div className="visit-calendar">
      <div className="calendar-head">
        <h2 aria-live="polite">{title}</h2>
        {undated.length > 0 && <button aria-expanded={undatedOpen} onClick={() => setUndatedOpen(!undatedOpen)}><CalendarX2 /> {t('{n} without a visit date', { n: undated.length })}</button>}
        <div className="spans" role="group" aria-label={t('How much to show')}>
          {SPANS.map(([id, label]) => <button key={id} type="button" aria-pressed={span === id} onClick={() => look({ span: id, at: month && sameMonth(at, now) ? now : at })}>{t(label)}</button>)}
        </div>
        <button onClick={() => look({ at: now })} disabled={now >= first && now < after}>{t('Today')}</button>
        <button className="icon" aria-label={t('Earlier')} onClick={() => step(-1)}><ChevronLeft /></button>
        <button className="icon" aria-label={t('Later')} onClick={() => step(1)}><ChevronRight /></button>
      </div>
      {undatedOpen && undated.length > 0 && (
        <section className="undated" aria-label={t('No visit date yet')}>
          <p className="facts">{t('Drag one onto a day. Jobs without a worker need one first.')}</p>
          <div>{undated.map((r) => entry(r, 'undated'))}</div>
        </section>
      )}
      <div className="weekdays" aria-hidden>{days.slice(0, 7).map((d) => <span key={d}>{weekday(d)}</span>)}</div>
      <div className={`visit-days span-${span}`}>
        {days.map((day) => {
          const visits = on(day);
          const shown = visits.length <= ROOM[span] ? visits : visits.slice(0, ROOM[span] - 1);
          return (
            <section key={day} aria-label={`${weekday(day, 'long')}, ${showDay(day)}`} {...target(day, (id) => move(id, day))}
              className={[month && !sameMonth(day, first) && 'outside', day === now && 'now', over === day && 'drop', !visits.length && 'free'].filter(Boolean).join(' ')}>
              <h3><span>{weekday(day)} </span>{Number(day.slice(8))}</h3>
              <div>{shown.map((r) => entry(r, span))}</div>
              {shown.length < visits.length && <button className="quiet" onClick={() => look({ span: 'week', at: day })}>{t('{n} more', { n: visits.length - shown.length })}</button>}
            </section>
          );
        })}
      </div>
      <p className="visit-key">{STANDINGS.map(([id, label]) => <span key={id}><i className={`is-${id}`} aria-hidden /> {t(label)}</span>)}</p>
    </div>
  );
}

/** Jobs without a worker in a row on top, and every worker below. A job moves by dragging it. Its own page can do the same. */
export function WorkerBoard({ data, repairs }: { data: Data; repairs: Repair[] }) {
  const { dragged, over, card, target } = useDrag();
  const waiting = repairs.filter((r) => r.status === 'new' || r.status === 'scheduled');
  const listed = (data.workers ?? []).map((w) => w.name);
  const names = [...new Set([...waiting.map((r) => r.worker).filter(Boolean), ...listed])].sort((a, b) => a.localeCompare(b));
  if (!names.length && !waiting.length) return <p className="empty">{t('No open repairs here.')}</p>;
  const when = (r: Repair) => {
    if (r.stuck) return t('Can’t finish');
    if (!r.scheduledOn) return t('No visit date yet');
    return passed(r) ? t('Visit was {when}', { when: relative(r.scheduledOn) }) : t('Visit {day}', { day: showDay(r.scheduledOn, false) });
  };
  const give = (id: string, name: string) => {
    const r = data.repairs.find((x) => x.id === id);
    if (!r || r.worker === name) return;
    const was = before(r);
    // Someone who is not on the list keeps the number from another of their jobs.
    const phone = data.workers?.find((w) => w.name === name)?.phone ?? waiting.find((x) => x.worker === name && x.workerPhone)?.workerPhone ?? '';
    assignWorker(r, name, phone, name ? r.scheduledOn : null);
    toast(!name ? (r.toldOn ? t('No worker any more. Tell {before}.', { before: r.worker }) : t('No worker any more.'))
      : r.toldOn && r.worker ? t('Now with {who}. Send it to them, and tell {before}.', { who: name, before: r.worker }) : t('Now with {who}. Send it to them.', { who: name }), () => updateRepair(id, was));
  };
  const lane = (name: string) => {
    const list = waiting.filter((r) => r.worker === name).sort(byVisit);
    return (
      <section key={name} className={`${over === `w ${name}` ? 'drop' : ''} ${name ? '' : 'nobody'}`} aria-label={name || t('No worker yet')} {...target(`w ${name}`, (id) => give(id, name))}>
        <h3>{name || t('No worker yet')} <small>{list.length ? plural(list.length, 'job') : name ? t('Free') : ''}</small>{!name && <small className="hint">{t('Drag a job onto the worker who should do it.')}</small>}</h3>
        <div>
          {list.map((r) => (
            <a key={r.id} href={`#repair-${r.id}`} className={`job-card ${dragged === r.id ? 'moving' : ''}`} {...card(r.id, `w ${name}`)}>
              <KindIcon title={r.title} type={r.type} />
              <span>
                <b>{titleShown(r.title)}</b>
                <small><BuildingName building={buildingOf(data, r)} />, {unitName(data, r.unitId)}</small>
                {(name || r.urgent) && <small className={passed(r) || r.stuck ? 'why' : ''}>{r.urgent && <b className="why">{t('Urgent')}{name && '. '}</b>}{name && when(r)}{r.worker && !r.toldOn && !r.stuck && `. ${t('Not sent yet')}`}</small>}
              </span>
            </a>
          ))}
          {!list.length && <p className="facts">{t('Drop a job here')}</p>}
        </div>
      </section>
    );
  };
  return <div className="worker-lanes">{lane('')}{names.map(lane)}</div>;
}
