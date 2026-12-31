import { useState, type CSSProperties } from 'react';
import type { Building, Data, Unit } from '@/data/types';
import { plural } from '@/lib/dates';
import { compareBuildings, compareUnits, compared, PER_APARTMENTS, showValue, type Measure } from '@/lib/compare';
import { typeIcons } from './kind';
import './charts.css';
import { say, t } from '@/lib/language';

const measures: [Measure, string][] = [['cost', say('Cost')], ['count', say('How many')], ['days', say('How long')]];
const periods = [[12, say('Last 12 months')], [36, say('Last 3 years')], [60, say('Last 5 years')]] as const;
const SHOWN = 6;
const FEW = 5;

const size = (value: number | null, top: number): CSSProperties => ({ width: `${top && value ? Math.max(1, (value / top) * 100) : 0}%` });

/** One question at a time: this building beside the others, or this apartment beside the rest of its building. */
export function Compare({ data, building, unit }: { data: Data; building: Building; unit?: Unit }) {
  const [measure, setMeasure] = useState<Measure>('cost');
  const [months, setMonths] = useState(12);
  const [against, setAgainst] = useState('');
  const [all, setAll] = useState(false);
  const c = unit ? compareUnits(data, unit.id, measure, months) : compareBuildings(data, building.id, measure, months, against);
  if (c.rows.length < 2)
    return <p className="empty">{unit ? t('Add another apartment to this building to compare them.') : t('Add another building to compare them.')}</p>;

  const id = unit?.id ?? building.id;
  const name = unit ? t('Apartment {label}', { label: unit.label }) : building.name;
  const picked = unit ? undefined : data.buildings.find((b) => b.id === against);
  const others = picked?.name ?? (unit ? t('the average of the other apartments') : t('the average of the other buildings'));
  const show = (n: number | null) => showValue(n, measure);
  const unitOf = measure === 'days' ? t('From report to finish.') : unit ? '' : measure === 'cost' ? t('Per apartment.') : t('For every {n} apartments.', { n: PER_APARTMENTS });
  const period = t(periods.find(([m]) => m === months)![1]).toLowerCase();

  const verdict = () => {
    if (!data.repairs.length) return t('No repairs recorded yet, so there is nothing to compare');
    if (c.mine === null) return t('No finished repairs to go by for {name} in the {period}', { name, period });
    if (c.other === null) return t('Nothing to compare {name} with in the {period}', { name, period });
    if (!c.mine) return t(measure === 'cost' ? 'Nothing was spent on {name} in the {period}' : 'No repairs for {name} in the {period}', { name, period });
    if (Math.min(c.mineRepairs, c.otherRepairs) < FEW) return t('Too few repairs in the {period} to compare yet', { period });
    return `${compared(c.mine, c.other, measure, { name, others, at: unit ? say('in') : say('at') })}${unit ? '' : measure === 'cost' ? t(', per apartment') : measure === 'count' ? t(', for its size') : ''}`;
  };

  const top = Math.max(c.average ?? 0, ...c.rows.map((r) => r.value ?? 0));
  const place = c.rows.findIndex((r) => r.id === id);
  const listed = all ? c.rows : c.rows.filter((_, i) => (place < SHOWN ? i < SHOWN : i < SHOWN - 1 || i === place));
  const topType = Math.max(0, ...c.types.flatMap((x) => [x.mine ?? 0, x.other ?? 0]));
  return (
    <div className="compare">
      <div className="chips" role="group" aria-label={t('What to compare')}>
        {measures.map(([m, label]) => <button key={m} aria-pressed={measure === m} onClick={() => setMeasure(m)}>{t(label)}</button>)}
      </div>
      <div className="picks">
        {!unit && (
          <select aria-label={t('Compare with')} value={picked ? against : ''} onChange={(e) => setAgainst(e.target.value)}>
            <option value="">{t('With the average building')}</option>
            {data.buildings.filter((b) => b.id !== id).map((b) => <option key={b.id} value={b.id}>{t('With {name}', { name: b.name })}</option>)}
          </select>
        )}
        <select aria-label={t('Period')} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {periods.map(([m, label]) => <option key={m} value={m}>{t(label)}</option>)}
        </select>
      </div>

      <div className="verdict" aria-live="polite">
        <h2>{verdict()}</h2>
        <dl>
          <div className="mine"><dt>{unit ? t('Apt {label}', { label: unit.label }) : name}</dt><dd>{show(c.mine)}</dd></div>
          <div><dt>{picked?.name ?? t('Average')}</dt><dd>{show(c.other)}</dd></div>
        </dl>
        <p className="facts">
          {[unitOf,
            t('Based on {repairs} here and {n} in {place}', { repairs: plural(c.mineRepairs, 'repair'), n: c.otherRepairs, place: picked?.name ?? (unit ? t('the other apartments') : t('the other buildings')) })
              + (c.mineRepairs > 0 && c.mineRepairs < FEW ? t(', so one repair can change this a lot.') : '.'),
            measure === 'cost' && c.noCost > 0 && t('{repairs} had no cost written down.', { repairs: plural(c.noCost, 'finished repair') }),
            measure === 'days' && t('Repairs reported and finished on the same date are left out.'),
            unit && t('Work on the whole building is not counted.')].filter(Boolean).join(' ')}
        </p>
      </div>

      {top > 0 && (
        <section>
          <h3>{unit ? t('All apartments here') : t('All buildings')}</h3>
          <ul className="bars">
            {listed.map((r) => (
              <li key={r.id} className={r.id === id ? 'mine' : r.id === against ? 'picked' : ''}>
                <a href={`#${r.href}`} aria-current={r.id === id ? 'page' : undefined}>
                  <span className="who" title={r.name}>{r.name}{!unit && <small>{plural(r.repairs, 'repair')}</small>}</span>
                  <span className="rail">
                    <i style={size(r.value, top)} />
                    <b>{show(r.value)}</b>
                    {c.average !== null && <em style={{ '--at': c.average / top } as CSSProperties} />}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="key">
            {c.average !== null && <span><i className="dash" /> {t('average of the others, {value}', { value: show(c.average) })}</span>}
            {c.rows.length > SHOWN && <button className="quiet" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: c.rows.length })}</button>}
          </p>
        </section>
      )}

      {c.types.length > 0 && (
        <section>
          <h3>{t('By type of repair')}</h3>
          <p className="key">
            <span><i className="block" /> {unit ? t('Apt {label}', { label: unit.label }) : name}</span>
            <span><i className="block other" /> {picked?.name ?? t('Average of the others')}</span>
          </p>
          <ul className="bars pairs">
            {c.types.map((x) => {
              const Icon = typeIcons[x.type];
              return (
                <li key={x.type}>
                  <span className={`who type-${x.type}`}><Icon aria-hidden /> {t(x.name)}</span>
                  <span className="rail mine"><i style={size(x.mine, topType)} /><b>{show(x.mine)}</b></span>
                  <span className="rail"><i style={size(x.other, topType)} /><b>{show(x.other)}</b></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
