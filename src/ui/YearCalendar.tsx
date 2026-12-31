import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Day } from '@/data/types';
import { sameMonth, showDay, today, twelveMonths } from '@/lib/dates';
import './calendar.css';
import { locale, t } from '@/lib/language';

/** Give href to go to a page, or onOpen to show something on this one. */
export type CalendarItem = {
  id: string;
  on: Day;
  title: string;
  detail?: string;
  /** Blue when left out. */
  level?: 'late' | 'soon' | 'ok';
} & ({ href: string; onOpen?: never } | { onOpen: () => void; href?: never });

const monthName = (first: Day, year = false) =>
  new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1).toLocaleDateString(locale(), { month: 'long', ...(year ? { year: 'numeric' } : {}) });

export function Entry({ item: i, full }: { item: CalendarItem; full?: boolean }) {
  const shared = { className: `due-date ${i.level ?? 'ok'}`, 'aria-label': [showDay(i.on), i.title, i.detail].filter(Boolean).join(', ') };
  const inside = <><b>{full ? showDay(i.on) : Number(i.on.slice(8))}</b><span>{i.title}{i.detail && <small>{i.detail}</small>}</span></>;
  return i.href !== undefined ? <a {...shared} href={i.href}>{inside}</a> : <button {...shared} onClick={i.onOpen}>{inside}</button>;
}

/** A busier month folds the rest away, so the rows stay even. */
const FULL = 5;

/** Twelve months from this one, each listing what falls in it. Items from before this month show above, under the heading in before. */
export function YearCalendar({ items, before, empty }: { items: CalendarItem[]; before: string; empty: string }) {
  const [skip, setSkip] = useState(0);
  const [full, setFull] = useState<string[]>([]);
  const now = today();
  const sorted = [...items].sort((a, b) => a.on.localeCompare(b.on));
  const months = twelveMonths(now, skip).map((first) => ({ first, items: sorted.filter((i) => sameMonth(i.on, first)) }));
  const old = skip === 0 ? sorted.filter((i) => i.on < months[0].first) : [];
  return (
    <>
      <div className="calendar-head">
        <button className="icon" aria-label={t('Earlier 12 months')} disabled={skip === 0} onClick={() => setSkip(skip - 12)}><ChevronLeft /></button>
        <h2 aria-live="polite">{t('{from} to {to}', { from: monthName(months[0].first, true), to: monthName(months[11].first, true) })}</h2>
        <button className="icon" aria-label={t('Next 12 months')} onClick={() => setSkip(skip + 12)}><ChevronRight /></button>
      </div>
      {old.length > 0 && <section className="overdue"><h3>{before}</h3><div>{old.map((i) => <Entry key={i.id} item={i} full />)}</div></section>}
      {months.every((m) => !m.items.length) && <p className="empty">{empty}</p>}
      <div className="calendar">
        {months.map(({ first, items: due }) => (
          <section key={first} className={`${due.length ? '' : 'quiet-month'} ${sameMonth(first, now) ? 'this-month' : ''}`}>
            <h3>{monthName(first)}{(first.slice(5, 7) === '01' || first === months[0].first) && <small> {first.slice(0, 4)}</small>}</h3>
            {(full.includes(first) || due.length <= FULL ? due : due.slice(0, FULL - 1)).map((i) => <Entry key={i.id} item={i} />)}
            {due.length > FULL && !full.includes(first) && <button className="quiet" onClick={() => setFull([...full, first])}>{t('{n} more', { n: due.length - FULL + 1 })}</button>}
          </section>
        ))}
      </div>
    </>
  );
}
