import type { Data, Unit } from '@/data/types';
import { money, plural, showDay } from '@/lib/dates';
import { byLabel, leaseEnding } from '@/lib/logic';

const filters = [['', 'All'], ['vacant', 'Vacant'], ['ending', 'Lease ending soon']];

const rentOf = (units: Unit[]) => units.reduce((s, u) => s + (u.tenant ? u.rent ?? 0 : 0), 0);

export function Apartments({ data, filter }: { data: Data; filter: string }) {
  const units = data.units.filter((u) => (filter === 'vacant' ? !u.tenant : filter === 'ending' ? leaseEnding(u) : true));
  return (
    <main className="column">
      <h1>Apartments</h1>
      <p className="facts">{plural(units.length, 'apartment')}{filter !== 'vacant' && `, ${money(rentOf(units))} in rent a month`}.</p>
      <nav className="chips links" aria-label="Show">
        {filters.map(([id, label]) => <a key={id} href={`#apartments${id && `-${id}`}`} aria-current={filter === id ? 'page' : undefined}>{label}</a>)}
      </nav>
      {!units.length && <p className="empty">None right now.</p>}
      {data.buildings.map((b) => {
        const mine = units.filter((u) => u.buildingId === b.id).sort(byLabel);
        if (!mine.length) return null;
        const vacant = mine.filter((u) => !u.tenant).length;
        const list = (
            <ul className="rows">
              {mine.map((u) => (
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
        // Hundreds of apartments start folded, one line for each building.
        return units.length > 80 ? (
          <details className="fold" key={b.id}>
            <summary><b>{b.name}</b><small>{plural(mine.length, 'apartment')}{filter !== 'vacant' && `, ${vacant} vacant`}</small>{filter !== 'vacant' && <span className="num">{money(rentOf(mine))}</span>}</summary>
            {list}
          </details>
        ) : (
          <section className="year" key={b.id}><h3>{b.name}<small>{mine.length}</small></h3>{list}</section>
        );
      })}
    </main>
  );
}
