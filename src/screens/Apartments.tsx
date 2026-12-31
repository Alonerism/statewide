import type { Data } from '@/data/types';
import { money, plural } from '@/lib/dates';
import { byName, leaseEnding, unitLight } from '@/lib/logic';
import { Key } from '@/ui/Facade';
import { UnitRows, rentOf } from '@/ui/UnitRows';

const filters = [['', 'All'], ['vacant', 'Vacant'], ['repairs', 'Repairs'], ['ending', 'Lease ending soon']];

export function Apartments({ data, filter }: { data: Data; filter: string }) {
  const units = data.units.filter((u) => (filter === 'vacant' ? !u.tenant : filter === 'repairs' ? unitLight(data, u.id) !== 'off' : filter === 'ending' ? leaseEnding(u) : true));
  const empty = units.filter((u) => !u.tenant).length;
  return (
    <main className="column">
      <h1>Apartments</h1>
      <p className="facts">{plural(units.length, 'apartment')}{filter !== 'vacant' && `, ${empty} vacant, ${money(rentOf(units))} in rent a month`}.</p>
      <nav className="chips links states" aria-label="Show">
        {filters.map(([id, label]) => <a key={id} href={`#apartments${id && `-${id}`}`} aria-current={filter === id ? 'page' : undefined}>{label}</a>)}
      </nav>
      {units.length > 0 && <Key />}
      {!units.length && <p className="empty">None right now.</p>}
      {[...data.buildings].sort(byName).map((b) => {
        const mine = units.filter((u) => u.buildingId === b.id);
        if (!mine.length) return null;
        const vacant = mine.filter((u) => !u.tenant).length;
        const list = <UnitRows data={data} units={mine} />;
        const broken = mine.filter((u) => unitLight(data, u.id) !== 'off');
        const urgent = broken.some((u) => unitLight(data, u.id) === 'urgent');
        // Hundreds of apartments start folded, one line for each building.
        return units.length > 80 ? (
          <details className="fold" key={b.id}>
            <summary><span className="place"><b>{b.name}</b><small>{plural(mine.length, 'apartment')}</small>{filter !== 'vacant' && vacant > 0 && <span className="vacant">{vacant} vacant</span>}{broken.length > 0 && <span className={`tag ${urgent ? 'urgent' : 'repair'}`}>{broken.length} with open {broken.length === 1 ? 'repair' : 'repairs'}</span>}</span>{filter !== 'vacant' && <span className="num">{money(rentOf(mine))}</span>}</summary>
            {list}
          </details>
        ) : (
          <section className="year" key={b.id}><h3>{b.name}<small>{mine.length}</small></h3>{list}</section>
        );
      })}
    </main>
  );
}
