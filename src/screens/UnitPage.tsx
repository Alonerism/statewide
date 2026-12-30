import { useState } from 'react';
import { Pencil, User } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { money, relative, showDay } from '@/lib/dates';
import { byLabel, getHistory, leaseEnding, unitLight } from '@/lib/logic';
import { Back } from '@/ui/bits';
import { Compare } from '@/ui/Compare';
import { UnitForm } from '@/ui/forms';
import { History } from '@/ui/History';

export function UnitPage({ data, building, unit, compare }: { data: Data; building: Building; unit: Unit; compare: boolean }) {
  const [open, setOpen] = useState<'unit' | null>(null);
  const items = getHistory(data, building.id, unit.id);
  const spent = items.reduce((s, i) => s + (i.cost ?? 0), 0);
  const all = data.units.filter((u) => u.buildingId === building.id).sort(byLabel);
  return (
    <main className="column">
      <Back href={`building-${building.id}`}>{building.name}</Back>
      <div className="title">
        <div>
          <h1>Apartment {unit.label}</h1>
          <p className="facts">{building.address}</p>
        </div>
      </div>
      <nav className="units" aria-label="Other apartments">
        {all.map((u) => (
          <a key={u.id} href={`#unit-${u.id}${compare ? '-compare' : ''}`} className={unitLight(data, u.id)} aria-current={u.id === unit.id ? 'page' : undefined}>{u.label}</a>
        ))}
      </nav>
      <div className="card tenant">
        <span className="kind" aria-hidden><User /></span>
        <div className="grow">
          <b>{unit.tenant || 'Vacant'}</b>
          {unit.phone && <a href={`tel:${unit.phone}`}>{unit.phone}</a>}
        </div>
        <button onClick={() => setOpen('unit')}><Pencil /> Edit</button>
        <dl>
          <div><dt>Rent</dt><dd>{unit.rent === null ? 'Not set' : `${money(unit.rent)} a month`}</dd></div>
          <div><dt>Lease ends</dt><dd>{unit.leaseEndsOn ? showDay(unit.leaseEndsOn) : 'Not set'}{unit.leaseEndsOn && leaseEnding(unit) && <small className="bad"> {relative(unit.leaseEndsOn)}</small>}</dd></div>
          <div><dt>Repairs so far</dt><dd>{items.length ? `${items.length}, ${money(spent)}` : 'None'}</dd></div>
        </dl>
        {unit.notes && <p>{unit.notes}</p>}
      </div>
      <nav className="tabs" aria-label={`Apartment ${unit.label}`}>
        <a href={`#unit-${unit.id}`} aria-current={compare ? undefined : 'page'}>History</a>
        <a href={`#unit-${unit.id}-compare`} aria-current={compare ? 'page' : undefined}>Compare</a>
      </nav>
      {compare ? <Compare data={data} building={building} unit={unit} /> : <History data={data} buildingId={building.id} unitId={unit.id} />}
      {open === 'unit' && <UnitForm unit={unit} onClose={() => setOpen(null)} />}
    </main>
  );
}
