import type { Data, Unit } from '@/data/types';
import { money, showDay } from '@/lib/dates';
import { byLabel, leaseEnding, unitLight } from '@/lib/logic';
import { marksOf } from '@/lib/marks';
import { MarkTag } from './Marks';

/** Rent of the occupied apartments together, in whole dollars. */
export const rentOf = (units: Unit[]) => Math.round(units.reduce((s, u) => s + (u.tenant ? u.rent ?? 0 : 0), 0));

/** Apartments with tenant, lease and rent. Cents only show on the apartment's own page. */
export function UnitRows({ data, units }: { data: Data; units: Unit[] }) {
  return (
    <ul className="rows flats">
      {[...units].sort(byLabel).map((u) => {
        const light = unitLight(data, u.id);
        const marks = marksOf(data, u);
        return (
          <li key={u.id} className={u.tenant ? undefined : 'vacant-unit'}>
            <a href={`#unit-${u.id}`}>
              <span className={`kind apt ${light}`}>{u.label}</span>
              <span className="grow">
                {u.tenant ? <b>{u.tenant}</b> : <b className="vacant">Vacant</b>}
                {u.leaseEndsOn && <small className={leaseEnding(u) ? 'bad' : ''}>Lease ends {showDay(u.leaseEndsOn)}</small>}
                {marks.map((m) => <small className="why" key={m.id}>{m.reason}</small>)}
              </span>
              {marks.map((m) => <MarkTag key={m.id} kind={m.kind} />)}
              {light !== 'off' && <span className={`tag ${light === 'urgent' ? 'urgent' : 'repair'}`}>{light === 'urgent' ? 'Urgent repair' : 'Open repair'}</span>}
              {u.rent !== null && <span className="num">{money(Math.round(u.rent))}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
