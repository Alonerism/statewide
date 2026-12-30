import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { money, plural, relative, showDay } from '@/lib/dates';
import { byLabel, getHistory, unitLight } from '@/lib/logic';
import { Back } from '@/ui/bits';
import { RepairForm, UnitForm } from '@/ui/forms';
import { History } from '@/ui/History';

export function UnitPage({ data, building, unit }: { data: Data; building: Building; unit: Unit }) {
  const [open, setOpen] = useState<'unit' | 'repair' | null>(null);
  const items = getHistory(data, building.id, unit.id);
  const spent = items.reduce((s, i) => s + (i.cost ?? 0), 0);
  const all = data.units.filter((u) => u.buildingId === building.id).sort(byLabel);
  return (
    <main className="narrow">
      <Back href={`building-${building.id}`}>{building.name}</Back>
      <div className="title">
        <h1>Apartment {unit.label}</h1>
        <button className="primary" onClick={() => setOpen('repair')}><Plus /> New repair</button>
      </div>
      <nav className="units" aria-label="Other apartments">
        {all.map((u) => (
          <a key={u.id} href={`#unit-${u.id}`} className={`window ${unitLight(data, u.id)} paint-${building.color % 5}`} aria-current={u.id === unit.id ? 'page' : undefined}>{u.label}</a>
        ))}
      </nav>
      <dl className="card">
        <div><dt>Tenant</dt><dd>{unit.tenant || 'Vacant'}</dd></div>
        <div><dt>Phone</dt><dd>{unit.phone ? <a href={`tel:${unit.phone}`}>{unit.phone}</a> : 'None'}</dd></div>
        <div><dt>Rent</dt><dd>{unit.rent === null ? 'Not set' : `${money(unit.rent)} a month`}</dd></div>
        <div><dt>Lease ends</dt><dd>{unit.leaseEndsOn ? `${showDay(unit.leaseEndsOn)}, ${relative(unit.leaseEndsOn)}` : 'Not set'}</dd></div>
        <div><dt>Repairs</dt><dd>{items.length ? `${plural(items.length, 'repair')}, ${money(spent)}` : 'None yet'}</dd></div>
        <button className="quiet" onClick={() => setOpen('unit')}><Pencil /> Edit</button>
        {unit.notes && <p>{unit.notes}</p>}
      </dl>
      <h2>What happened here</h2>
      <History data={data} buildingId={building.id} unitId={unit.id} />
      {open === 'unit' && <UnitForm unit={unit} onClose={() => setOpen(null)} />}
      {open === 'repair' && <RepairForm data={data} buildingId={building.id} unitId={unit.id} onClose={() => setOpen(null)} />}
    </main>
  );
}
