import type { Unit } from '@/data/types';
import { money, showDay } from '@/lib/dates';
import { byLabel, leaseEnding } from '@/lib/logic';

/** Rent of the occupied apartments together, in whole dollars. */
export const rentOf = (units: Unit[]) => Math.round(units.reduce((s, u) => s + (u.tenant ? u.rent ?? 0 : 0), 0));

/** Apartments with tenant, lease and rent. Cents only show on the apartment's own page. */
export function UnitRows({ units }: { units: Unit[] }) {
  return (
    <ul className="rows flats">
      {[...units].sort(byLabel).map((u) => (
        <li key={u.id}>
          <a href={`#unit-${u.id}`}>
            <span className="kind apt">{u.label}</span>
            <span className="grow">
              {u.tenant ? <b>{u.tenant}</b> : <b className="vacant">Vacant</b>}
              {u.leaseEndsOn && <small className={leaseEnding(u) ? 'bad' : ''}>Lease ends {showDay(u.leaseEndsOn)}</small>}
            </span>
            {u.rent !== null && <span className="num">{money(Math.round(u.rent))}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
