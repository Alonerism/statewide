import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import type { Building, Data, Unit } from '@/data/types';
import { showDay } from '@/lib/dates';
import { t } from '@/lib/language';
import { addressLine, byLabel, codeName, unitLight } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { go } from '@/lib/route';
import { BuildingName } from '@/ui/BuildingName';
import { CameFrom } from '@/ui/CameFrom';
import { CompareUnit } from '@/ui/CompareUnit';
import { RepairForm, UnitForm } from '@/ui/forms';
import { History } from '@/ui/History';
import { Marks } from '@/ui/Marks';
import { StoryDialog } from '@/ui/Story';
import { OpenRepairs, UnitFacts, repairsIn, spentOn } from '@/ui/UnitDialog';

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

const MOST_PHOTOS = 8;

export function UnitPage({ data, building, unit, compare }: { data: Data; building: Building; unit: Unit; compare: boolean }) {
  const [open, setOpen] = useState<'unit' | 'past' | null>(null);
  const [story, setStory] = useState<string | null>(null);
  const repairs = repairsIn(data, unit);
  const now = repairs.filter((r) => r.status !== 'done').sort((a, b) => Number(b.urgent) - Number(a.urgent));
  /** Those of open repairs already show with the repair itself. */
  const photos = repairs.filter((r) => r.status === 'done').flatMap((r) => r.photos.map((photo) => ({ photo, repair: r })));
  const all = data.units.filter((u) => u.buildingId === building.id).sort(byLabel);
  const told = repairs.find((r) => r.id === story);
  return (
    <main className="column">
      <CameFrom data={data} href={`building-${building.id}`} label={codeName(building)} />
      <div className="title">
        <div>
          <h1>{t('Apartment {unit}', { unit: unit.label })}{!unit.tenant && <> <span className="tag vacant">{t('Vacant')}</span></>}</h1>
          <p className="facts"><a className="to-building" href={`#building-${building.id}`}><BuildingName building={building} /></a>{addressLine(building) && `, ${building.address}`}</p>
        </div>
        {all.length > 1 && <Neighbors data={data} all={all} unit={unit} compare={compare} />}
      </div>
      <div className="unit-box unit-page">
        <div className="unit-main">
          <OpenRepairs data={data} repairs={now} onStory={(r) => setStory(r.id)} />
          <div>
            <nav className="tabs" aria-label={t('Apartment {unit}', { unit: unit.label })}>
              <a href={`#unit-${unit.id}`} aria-current={compare ? undefined : 'page'}>{t('History')}</a>
              <a href={`#unit-${unit.id}-compare`} aria-current={compare ? 'page' : undefined}>{t('Compare')}</a>
            </nav>
            {compare ? <CompareUnit data={data} building={building} unit={unit} /> : (
              <>
                {photos.length > 0 && (
                  <section className="snapshots">
                    <h2>{t('Photos from here')}</h2>
                    <div>{photos.slice(0, MOST_PHOTOS).map(({ photo, repair }) => (
                      <button key={photo.id} type="button" onClick={() => setStory(repair.id)}>
                        <img src={photo.url} alt="" loading="lazy" /><b>{titleShown(repair.title)}</b><small>{t(photo.after ? 'After' : 'Before')}, {showDay(photo.on)}</small>
                      </button>
                    ))}</div>
                    {photos.length > MOST_PHOTOS && <p className="facts">{t('{n} more photos are with their repairs below.', { n: photos.length - MOST_PHOTOS })}</p>}
                  </section>
                )}
                <div className="title"><h2>{t('Repairs in this apartment')}</h2><button className="quiet" onClick={() => setOpen('past')}><Plus /> {t('Add a past repair')}</button></div>
                <History data={data} buildingId={building.id} unitId={unit.id} />
              </>
            )}
          </div>
        </div>
        <div className="unit-side">
          <UnitFacts unit={unit} spent={spentOn(repairs)} />
          {unit.notes && <p className="unit-note">{unit.notes}</p>}
          <button onClick={() => setOpen('unit')}><Pencil /> {t('Edit')}</button>
          <Marks key={unit.id} data={data} unit={unit} />
          {!!unit.past?.length && <section className="lived-here"><h3>{t('Who lived here before')}</h3>{unit.past.map((p) => <p key={`${p.name}${p.until}`}>{p.name}<small>{t('until {day}', { day: showDay(p.until) })}</small></p>)}</section>}
        </div>
      </div>
      {told && <StoryDialog data={data} repair={told} onClose={() => setStory(null)} />}
      {open === 'past' && <RepairForm data={data} buildingId={building.id} unitId={unit.id} history onClose={() => setOpen(null)} />}
      {open === 'unit' && <UnitForm unit={unit} onClose={() => setOpen(null)} />}
    </main>
  );
}
