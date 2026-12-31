import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Data, Day, Repair } from '@/data/types';
import { addDays, relative, showDay, startOfWeek, today } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { codeName, unitName } from '@/lib/logic';
import { Entry, type CalendarItem } from './YearCalendar';
import { locale, t } from '@/lib/language';

const place = (data: Data, r: Repair) => `${codeName(data.buildings.find((b) => b.id === r.buildingId))}, ${unitName(data, r.unitId)}`;
const passed = (r: Repair) => r.status === 'scheduled' && r.scheduledOn !== null && r.scheduledOn < today();
const level = (r: Repair) => (passed(r) || (r.urgent && !r.scheduledOn) ? 'late' : r.urgent ? 'soon' : 'ok');
const byVisit = (a: Repair, b: Repair) => (a.scheduledOn ?? '9').localeCompare(b.scheduledOn ?? '9');

const DAYS = 14;

/** Two weeks of visits. Repairs that still need a date stay in view below. */
export function VisitCalendar({ data, repairs }: { data: Data; repairs: Repair[] }) {
  const [skip, setSkip] = useState(0);
  const now = today();
  const first = addDays(startOfWeek(now), skip * DAYS);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(first, i));
  const waiting = repairs.filter((r) => r.status !== 'review');
  const on = (day: Day) => waiting.filter((r) => r.scheduledOn === day);
  const item = (r: Repair, day: Day): CalendarItem => ({ id: r.id, on: day, title: titleShown(r.title), detail: [place(data, r), r.worker].filter(Boolean).join('. '), level: level(r), href: `#repair-${r.id}` });
  const late = waiting.filter((r) => passed(r) && r.scheduledOn! < first && skip === 0).sort(byVisit);
  const undated = waiting.filter((r) => !r.scheduledOn);
  const weekday = (day: Day) => new Date(`${day}T12:00`).toLocaleDateString(locale(), { weekday: 'short' });
  return (
    <>
      <div className="calendar-head">
        <button className="icon" aria-label={t('Earlier 2 weeks')} onClick={() => setSkip(skip - 1)}><ChevronLeft /></button>
        <h2 aria-live="polite">{t('{from} to {to}', { from: showDay(first, false), to: showDay(days[DAYS - 1], false) })}</h2>
        <button className="icon" aria-label={t('Next 2 weeks')} onClick={() => setSkip(skip + 1)}><ChevronRight /></button>
      </div>
      {late.length > 0 && <section className="overdue"><h3>{t('Visit date passed, not closed')}</h3><div>{late.map((r) => <Entry key={r.id} item={item(r, r.scheduledOn!)} full />)}</div></section>}
      <div className="fortnight">
        {days.map((day) => {
          const visits = on(day);
          return (
            <section key={day} className={`${visits.length ? '' : 'no-visits'} ${day === now ? 'this-day' : ''} ${day < now ? 'gone' : ''}`}>
              <h3>{weekday(day)} <b>{Number(day.slice(8))}</b>{day === now && <small> {t('Today')}</small>}</h3>
              {visits.map((r) => (
                <a key={r.id} title={[place(data, r), r.worker].filter(Boolean).join('. ')} className={`due-date ${level(r)}`} href={`#repair-${r.id}`}><span>{titleShown(r.title)}<small>{unitName(data, r.unitId)}</small></span></a>
              ))}
            </section>
          );
        })}
      </div>
      {days.every((d) => !on(d).length) && <p className="empty">{t('No visits in these two weeks.')}</p>}
      {undated.length > 0 && (
        <section className="overdue undated">
          <h3>{t('No visit date yet')}</h3>
          <div>{undated.map((r) => <a key={r.id} className={`due-date ${level(r)}`} href={`#repair-${r.id}`}><span>{titleShown(r.title)}<small>{place(data, r)}</small></span></a>)}</div>
        </section>
      )}
    </>
  );
}

/** What each worker has on their plate. Repairs without a worker come first. */
export function WorkerBoard({ data, repairs }: { data: Data; repairs: Repair[] }) {
  const waiting = repairs.filter((r) => r.status !== 'review');
  const names = [...new Set(waiting.map((r) => r.worker))].sort((a, b) => Number(a !== '') - Number(b !== '') || a.localeCompare(b));
  if (!names.length) return <p className="empty">{t('No open repairs here.')}</p>;
  const when = (r: Repair) => {
    if (!r.scheduledOn) return t('No date yet');
    return passed(r) ? t('Was {day}, {when}', { day: showDay(r.scheduledOn, false), when: relative(r.scheduledOn) }) : showDay(r.scheduledOn, false);
  };
  return (
    <div className="calendar workers">
      {names.map((name) => {
        const list = waiting.filter((r) => r.worker === name).sort(byVisit);
        return (
          <section key={name}>
            <h3>{name || t('No worker yet')} <small>{list.length}</small></h3>
            {list.map((r) => <a key={r.id} className={`due-date ${level(r)}`} href={`#repair-${r.id}`}><span>{titleShown(r.title)}<small>{place(data, r)}</small><small>{when(r)}</small></span></a>)}
          </section>
        );
      })}
    </div>
  );
}
