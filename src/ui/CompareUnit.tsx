import { useState } from 'react';
import { CalendarClock, CircleDollarSign, Wrench, type LucideIcon } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { compareUnits, showValue, type Comparison, type Measure } from '@/lib/compare';
import { say, t } from '@/lib/language';
import { Front } from './Facade';
import './compareUnit.css';

const periods = [[12, say('Last 12 months')], [36, say('Last 3 years')], [60, say('Last 5 years')]] as const;
const cards: { id: Measure; icon: LucideIcon; name: string; painted: string }[] = [
  { id: 'cost', icon: CircleDollarSign, name: say('Material cost'), painted: say('Material cost of each apartment') },
  { id: 'count', icon: Wrench, name: say('Repairs'), painted: say('Repairs in each apartment') },
  { id: 'days', icon: CalendarClock, name: say('Time to fix'), painted: say('Time to fix in each apartment') },
];
/** Light to dark, one step for each quarter of the highest. */
const SHADES = ['#cfe0ff', '#8fb4fb', '#3f78ea', '#123a99'];

/** The short answer on a card. Few repairs make big jumps, so only a clear difference is called one. */
function says(c: Comparison): string {
  if (c.mine === null || c.other === null) return t('Nothing to compare');
  if (!c.mine && !c.other) return t('None in the whole building');
  if (!c.mine) return t('None here');
  if (!c.other) return t('Only this one');
  const ratio = c.mine / c.other;
  return ratio >= 1.95 ? t('{n} times the average', { n: ratio >= 10 ? Math.round(ratio) : Number(ratio.toFixed(1)) }) : ratio > 1.15 ? t('Above average') : ratio < 0.85 ? t('Below average') : t('About average');
}

/** This apartment beside the others in its building: three numbers, and the building painted by the one that is picked. */
export function CompareUnit({ data, building, unit }: { data: Data; building: Building; unit: Unit }) {
  const [months, setMonths] = useState(36);
  const [picked, setPicked] = useState<Measure>('cost');
  const all = cards.map((card) => ({ ...card, c: compareUnits(data, unit.id, card.id, months) }));
  const { c, painted } = all.find((x) => x.id === picked)!;
  if (c.rows.length < 2) return <p className="empty">{t('Add another apartment to this building to compare them.')}</p>;
  const top = Math.max(0, ...c.rows.map((r) => r.value ?? 0));
  const place = c.rows.findIndex((r) => r.id === unit.id) + 1;
  const valueOf = new Map(c.rows.map((r) => [r.id, r.value]));
  return (
    <div className="beside-others">
      <header>
        <p>{t('Apartment {label} beside the other {n} in this building.', { label: unit.label, n: c.rows.length - 1 })}</p>
        <select aria-label={t('Period')} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {periods.map(([m, label]) => <option key={m} value={m}>{t(label)}</option>)}
        </select>
      </header>
      <div className="versus" role="group" aria-label={t('What to compare')}>
        {all.map(({ id, icon: Icon, name, c: x }) => {
          const most = Math.max(x.mine ?? 0, x.other ?? 0);
          const bar = (v: number | null) => ({ width: `${most && v ? Math.max(3, (v / most) * 100) : 0}%` });
          return (
            <button key={id} type="button" aria-pressed={picked === id} onClick={() => setPicked(id)}>
              <span className="versus-name"><Icon aria-hidden /> {t(name)}</span>
              <strong>{showValue(x.mine, id)}</strong>
              <i className="versus-bar mine"><em style={bar(x.mine)} /></i>
              <i className="versus-bar"><em style={bar(x.other)} /></i>
              <small>{t('Average here: {value}', { value: showValue(x.other, id) })}</small>
              <span className="versus-says">{says(x)}</span>
            </button>
          );
        })}
      </div>
      {top > 0 ? (
        <section className="painted">
          <h3>{t(painted)}</h3>
          <p className="facts">{(valueOf.get(unit.id) ?? 0) > 0 ? t('Number {place} of {n}, from high to low. Press an apartment to open it.', { place, n: c.rows.length }) : t('Press an apartment to open it.')}</p>
          <Front data={data} building={building} look={(u) => {
            const value = valueOf.get(u.id) ?? null;
            const shade = value ? Math.min(SHADES.length, Math.ceil((value / top) * SHADES.length)) : 0;
            return {
              href: `unit-${u.id}-compare`,
              className: `shade ${u.id === unit.id ? 'this-one' : ''}`,
              style: { background: shade ? SHADES[shade - 1] : '#fff', color: shade > 2 ? '#fff' : 'var(--ink)' },
              text: `${t('Apt {label}', { label: u.label })}: ${showValue(value, picked)}`,
            };
          }} />
          <p className="scale"><span>{t(picked === 'days' ? 'nothing to go by' : 'none')}</span><i style={{ background: '#fff' }} />{SHADES.map((s) => <i key={s} style={{ background: s }} />)}<span>{t('up to {value}', { value: showValue(top, picked) })}</span><span className="this-key"><i />{t('this apartment')}</span></p>
        </section>
      ) : <p className="empty">{t('No repairs in this building’s apartments in that time.')}</p>}
      <p className="facts">{t('Work on the whole building is not counted.')} {picked === 'days' && t('Repairs reported and finished on the same date are left out.')}{picked === 'cost' && t('Only material, as the workers report it.')}</p>
    </div>
  );
}
