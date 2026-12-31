import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, User } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { money, relative, showDay } from '@/lib/dates';
import { addressLine, byLabel, getHistory, leaseEnding, unitLight } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back } from '@/ui/bits';
import { Compare } from '@/ui/Compare';
import { UnitForm } from '@/ui/forms';
import { History } from '@/ui/History';

/** Up to this many apartments fit as buttons. A bigger building gets a list to pick from. */
const FEW = 20;

function Neighbors({ data, all, unit, compare }: { data: Data; all: Unit[]; unit: Unit; compare: boolean }) {
  const at = all.findIndex((u) => u.id === unit.id);
  const to = (u: Unit) => `unit-${u.id}${compare ? '-compare' : ''}`;
  const step = (u: Unit | undefined, side: 'Previous' | 'Next') => u && (
    <a className="button" href={`#${to(u)}`} aria-label={`${side}, apartment ${u.label}`}>{side === 'Previous' && <ChevronLeft />}{u.label}{side === 'Next' && <ChevronRight />}</a>
  );
  return (
    <nav className="neighbors" aria-label="Other apartments">
      {step(all[at - 1], 'Previous')}
      <select aria-label="Go to an apartment" value={unit.id} onChange={(e) => go(to(all.find((u) => u.id === e.target.value)!))}>
        {all.map((u) => <option key={u.id} value={u.id}>{u.label}{unitLight(data, u.id) !== 'off' ? ', repair open' : u.tenant ? '' : ', vacant'}</option>)}
      </select>
      {step(all[at + 1], 'Next')}
    </nav>
  );
}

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
          {addressLine(building) && <p className="facts">{building.address}</p>}
        </div>
      </div>
      {all.length > FEW ? <Neighbors data={data} all={all} unit={unit} compare={compare} /> : <nav className="units" aria-label="Other apartments">
        {all.map((u) => (
          <a key={u.id} href={`#unit-${u.id}${compare ? '-compare' : ''}`} className={unitLight(data, u.id)} aria-current={u.id === unit.id ? 'page' : undefined}>{u.label}</a>
        ))}
      </nav>}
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
