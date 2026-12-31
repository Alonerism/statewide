import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, User } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { money, plural, relative, showDay } from '@/lib/dates';
import { t } from '@/lib/language';
import { addressLine, byLabel, getHistory, leaseEnding, unitLight, callLink } from '@/lib/logic';
import { go } from '@/lib/route';
import { Back } from '@/ui/bits';
import { Compare } from '@/ui/Compare';
import { RepairForm, UnitForm } from '@/ui/forms';
import { History } from '@/ui/History';
import { Marks } from '@/ui/Marks';

function Neighbors({ data, all, unit, compare }: { data: Data; all: Unit[]; unit: Unit; compare: boolean }) {
  const at = all.findIndex((u) => u.id === unit.id);
  const to = (u: Unit) => `unit-${u.id}${compare ? '-compare' : ''}`;
  const step = (u: Unit | undefined, side: 'Previous' | 'Next') => u && (
    <a className="button" href={`#${to(u)}`} aria-label={side === 'Previous' ? t('Previous, apartment {unit}', { unit: u.label }) : t('Next, apartment {unit}', { unit: u.label })}>{side === 'Previous' && <ChevronLeft />}{u.label}{side === 'Next' && <ChevronRight />}</a>
  );
  return (
    <nav className="neighbors" aria-label={t('Other apartments')}>
      {step(all[at - 1], 'Previous')}
      <select aria-label={t('Go to an apartment')} value={unit.id} onChange={(e) => go(to(all.find((u) => u.id === e.target.value)!))}>
        {all.map((u) => <option key={u.id} value={u.id}>{u.label}{unitLight(data, u.id) !== 'off' ? `, ${t('repair open')}` : u.tenant ? '' : `, ${t('vacant')}`}</option>)}
      </select>
      {step(all[at + 1], 'Next')}
    </nav>
  );
}

export function UnitPage({ data, building, unit, compare }: { data: Data; building: Building; unit: Unit; compare: boolean }) {
  const [open, setOpen] = useState<'unit' | 'past' | null>(null);
  const items = getHistory(data, building.id, unit.id);
  const spent = items.reduce((s, i) => s + (i.cost ?? 0), 0);
  const all = data.units.filter((u) => u.buildingId === building.id).sort(byLabel);
  return (
    <main className="column">
      <Back href={`building-${building.id}`}>{building.name}</Back>
      <div className="title">
        <div>
          <h1>{t('Apartment {unit}', { unit: unit.label })}</h1>
          {addressLine(building) && <p className="facts">{building.address}</p>}
        </div>
        {all.length > 1 && <Neighbors data={data} all={all} unit={unit} compare={compare} />}
      </div>
      <div className="card tenant">
        <span className="kind" aria-hidden><User /></span>
        <div className="grow">
          {unit.tenant ? <b>{unit.tenant}</b> : <b className="vacant">{t('Vacant')}</b>}
          {unit.phone && <a href={callLink(unit.phone)}>{unit.phone}</a>}
        </div>
        <button onClick={() => setOpen('unit')}><Pencil /> {t('Edit')}</button>
        <dl>
          <div><dt>{t('Rent')}</dt><dd>{unit.rent === null ? t('Not set') : t('{money} a month', { money: money(unit.rent) })}</dd></div>
          <div><dt>{t('Lease ends')}</dt><dd>{unit.leaseEndsOn ? showDay(unit.leaseEndsOn) : t('Not set')}{unit.leaseEndsOn && leaseEnding(unit) && <small className="bad"> {relative(unit.leaseEndsOn)}</small>}</dd></div>
          <div><dt>{t('Repairs so far')}</dt><dd>{items.length ? `${plural(items.length, 'repair')}${spent ? `, ${money(spent)}` : ''}` : t('None')}</dd></div>
        </dl>
        {unit.notes && <p>{unit.notes}</p>}
        {!!unit.past?.length && <details><summary>{t('Who lived here before')}</summary>{unit.past.map((p) => <p key={`${p.name}${p.until}`}>{t('{name}, until {day}', { name: p.name, day: showDay(p.until) })}</p>)}</details>}
      </div>
      <Marks key={unit.id} data={data} unit={unit} />
      <nav className="tabs" aria-label={t('Apartment {unit}', { unit: unit.label })}>
        <a href={`#unit-${unit.id}`} aria-current={compare ? undefined : 'page'}>{t('History')}</a>
        <a href={`#unit-${unit.id}-compare`} aria-current={compare ? 'page' : undefined}>{t('Compare')}</a>
      </nav>
      {compare ? <Compare data={data} building={building} unit={unit} /> : <><div className="title"><h2>{t('Repairs in this apartment')}</h2><button className="quiet" onClick={() => setOpen('past')}><Plus /> {t('Add a past repair')}</button></div><History data={data} buildingId={building.id} unitId={unit.id} /></>}
      {open === 'past' && <RepairForm data={data} buildingId={building.id} unitId={unit.id} history onClose={() => setOpen(null)} />}
      {open === 'unit' && <UnitForm unit={unit} onClose={() => setOpen(null)} />}
    </main>
  );
}
