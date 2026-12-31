import type { Unit } from '@/data/types';
import { money, showDay } from '@/lib/dates';
import { byLabel, leaseEnding } from '@/lib/logic';

export const rentOf = (units: Unit[]) => units.reduce((s, u) => s + (u.tenant ? u.rent ?? 0 : 0), 0);

/** Apartments with tenant, lease and rent. */
export function UnitRows({ units }: { units: Unit[] }) {
  return (
    <ul className="rows">
      {[...units].sort(byLabel).map((u) => (
        <li key={u.id}>
          <a href={`#unit-${u.id}`}>
            <span className="kind apt">{u.label}</span>
            <span className="grow">
              <b>{u.tenant || 'Vacant'}</b>
              {u.leaseEndsOn && <small className={leaseEnding(u) ? 'bad' : ''}>Lease ends {showDay(u.leaseEndsOn)}</small>}
            </span>
            {u.rent !== null && <span className="num">{money(u.rent)}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
