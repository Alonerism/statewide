import { useState, type CSSProperties } from 'react';
import type { Building, Data, Unit } from '@/data/types';
import { plural } from '@/lib/dates';
import { compareBuildings, compareUnits, inWords, PER_APARTMENTS, showValue, type Measure } from '@/lib/compare';
import { typeIcons } from './kind';
import './charts.css';

const measures: [Measure, string][] = [['cost', 'Cost'], ['count', 'Number of repairs'], ['days', 'Days to finish']];
const periods = [[12, 'Last 12 months'], [36, 'Last 3 years'], [60, 'Last 5 years']] as const;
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
    return <p className="empty">{unit ? 'Add another apartment to this building to compare them.' : 'Add another building to compare them.'}</p>;

  const id = unit?.id ?? building.id;
  const name = unit ? `Apartment ${unit.label}` : building.name;
  const picked = unit ? undefined : data.buildings.find((b) => b.id === against);
  const others = picked?.name ?? (unit ? `the average of the other apartments` : 'the average of the other buildings');
  const show = (n: number | null) => showValue(n, measure);
  const unitOf = measure === 'days' ? 'from report to finish' : unit ? '' : measure === 'cost' ? 'per apartment' : `for every ${PER_APARTMENTS} apartments`;
  const period = periods.find(([m]) => m === months)![1].toLowerCase();

  const verdict = () => {
    if (!data.repairs.length) return 'No repairs recorded yet, so there is nothing to compare';
    if (c.mine === null) return `No finished repairs to go by for ${name} in the ${period}`;
    if (c.other === null) return `Nothing to compare ${name} with in the ${period}`;
    if (!c.mine) return `${measure === 'cost' ? 'Nothing was spent on' : 'No repairs for'} ${name} in the ${period}`;
    if (Math.min(c.mineRepairs, c.otherRepairs) < FEW) return `Too few repairs in the ${period} to compare yet`;
    const words = `${inWords(c.mine, c.other)} ${others}`;
    if (measure === 'cost') return `Repairs ${unit ? 'in' : 'at'} ${name} cost ${words}${unit ? '' : ', per apartment'}`;
    if (measure === 'count') return `${name} had ${words.replace(/ times /, ' times as many repairs as ').replace(/about the same as/, 'about as many repairs as').replace(/(more|less) than/, (_, w) => `${w === 'less' ? 'fewer' : 'more'} repairs than`)}${unit ? '' : ', for its size'}`;
    return `Repairs ${unit ? 'in' : 'at'} ${name} took ${words.replace(/ times /, ' times as long as ').replace(/about the same as/, 'about as long as').replace(/(more|less) than/, (_, w) => `${w === 'less' ? 'less' : 'more'} time than`)}`;
  };

  const top = Math.max(c.average ?? 0, ...c.rows.map((r) => r.value ?? 0));
  const place = c.rows.findIndex((r) => r.id === id);
  const listed = all ? c.rows : c.rows.filter((_, i) => (place < SHOWN ? i < SHOWN : i < SHOWN - 1 || i === place));
  const topType = Math.max(0, ...c.types.flatMap((t) => [t.mine ?? 0, t.other ?? 0]));
  return (
    <div className="compare">
      <div className="chips" role="group" aria-label="What to compare">
        {measures.map(([m, label]) => <button key={m} aria-pressed={measure === m} onClick={() => setMeasure(m)}>{label}</button>)}
      </div>
      <div className="picks">
        {!unit && (
          <select aria-label="Compare with" value={picked ? against : ''} onChange={(e) => setAgainst(e.target.value)}>
            <option value="">With the average building</option>
            {data.buildings.filter((b) => b.id !== id).map((b) => <option key={b.id} value={b.id}>With {b.name}</option>)}
          </select>
        )}
        <select aria-label="Period" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {periods.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
        </select>
      </div>

      <div className="verdict" aria-live="polite">
        <h2>{verdict()}</h2>
        <dl>
          <div className="mine"><dt>{unit ? `Apt ${unit.label}` : name}</dt><dd>{show(c.mine)}</dd></div>
          <div><dt>{picked?.name ?? 'Average'}</dt><dd>{show(c.other)}</dd></div>
        </dl>
        <p className="facts">
          {unitOf && `${unitOf[0].toUpperCase()}${unitOf.slice(1)}. `}Based on {plural(c.mineRepairs, 'repair')} here and {c.otherRepairs} in {picked?.name ?? (unit ? 'the other apartments' : 'the other buildings')}
          {c.mineRepairs > 0 && c.mineRepairs < FEW ? ', so one repair can change this a lot.' : '.'}
          {measure === 'cost' && c.noCost > 0 && ` ${plural(c.noCost, 'finished repair')} had no cost written down.`}
          {measure === 'days' && ' Repairs reported and finished on the same date are left out.'}
          {unit && ' Work on the whole building is not counted.'}
        </p>
      </div>

      {top > 0 && (
        <section>
          <h3>{unit ? 'All apartments here' : 'All buildings'}</h3>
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
            {c.average !== null && <span><i className="dash" /> average of the others, {show(c.average)}</span>}
            {c.rows.length > SHOWN && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${c.rows.length}`}</button>}
          </p>
        </section>
      )}

      {c.types.length > 0 && (
        <section>
          <h3>By type of repair</h3>
          <p className="key">
            <span><i className="block" /> {unit ? `Apt ${unit.label}` : name}</span>
            <span><i className="block other" /> {picked?.name ?? 'Average of the others'}</span>
          </p>
          <ul className="bars pairs">
            {c.types.map((t) => {
              const Icon = typeIcons[t.type];
              return (
                <li key={t.type}>
                  <span className={`who type-${t.type}`}><Icon aria-hidden /> {t.name}</span>
                  <span className="rail mine"><i style={size(t.mine, topType)} /><b>{show(t.mine)}</b></span>
                  <span className="rail"><i style={size(t.other, topType)} /><b>{show(t.other)}</b></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
