import { useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import type { Building, Data, Repair, Unit } from '@/data/types';
import { addMonths, money, plural, relative, showDay, today } from '@/lib/dates';
import { say, t } from '@/lib/language';
import { byLabel, byName, codeName, costOf, leaseEnding, leaseShown, unitLight, vacantSince } from '@/lib/logic';
import { colorOf, kindsUsed, marksOf } from '@/lib/marks';
import { titleShown } from '@/lib/problems';
import { go } from '@/lib/route';
import { repairDay } from '@/lib/timeline';
import { MarkTag } from '@/ui/Marks';
import { rentOf } from '@/ui/UnitRows';
import '@/ui/roll.css';

const filters = [['', say('Everyone')], ['vacant', say('Vacant#many')], ['repairs', say('Open repairs')], ['ending', say('Lease ending soon')], ['marked', say('Marked')]];
const STEP = 50;

type Column = 'place' | 'tenant' | 'rent' | 'lease' | 'open' | 'spent';
interface Line { unit: Unit; building: Building; open: Repair[]; spent: number }

/** Empty ones always come last, whichever way the list runs. */
const sorters: Record<Column, (l: Line) => string | number | null> = {
  place: () => null,
  tenant: (l) => l.unit.tenant.toLowerCase() || null,
  rent: (l) => l.unit.rent,
  lease: (l) => (l.unit.tenant ? l.unit.leaseEndsOn : vacantSince(l.unit)),
  open: (l) => l.open.length + (l.open.some((r) => r.urgent) ? 100 : 0) || null,
  spent: (l) => l.spent || null,
};
/** Money and repairs are looked at from the highest. */
const highFirst: Column[] = ['rent', 'open', 'spent'];

/** Kept while the program is open, so the list is as it was after a look at one apartment. */
let last = { find: '', building: '', by: 'place' as Column, down: false };

/** Every apartment and tenant of all buildings in one list, to find, sort and add up. One building at a time is what Home is for. */
export function Apartments({ data, filter, kind }: { data: Data; filter: string; kind: string }) {
  const [look, setLook] = useState(last);
  const [most, setMost] = useState(STEP);
  const change = (to: Partial<typeof last>) => { last = { ...look, ...to }; setLook(last); setMost(STEP); };
  const { find, by, down } = look;
  const buildings = [...data.buildings].sort(byName);
  const within = buildings.some((b) => b.id === look.building) ? look.building : '';
  const kinds = kindsUsed(data, data.units);
  const from = addMonths(today(), -12);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);

  const lines: Line[] = buildings.filter((b) => !within || b.id === within).flatMap((building) =>
    data.units.filter((u) => u.buildingId === building.id).sort(byLabel).map((unit) => {
      const mine = data.repairs.filter((r) => r.unitId === unit.id);
      return { unit, building, open: mine.filter((r) => r.status !== 'done'), spent: mine.reduce((s, r) => s + (r.status === 'done' && repairDay(r) > from ? costOf(r) ?? 0 : 0), 0) };
    }));
  const found = lines.filter(({ unit: u, building: b }) =>
    (filter === 'vacant' ? !u.tenant : filter === 'repairs' ? unitLight(data, u.id) !== 'off' : filter === 'ending' ? leaseEnding(u) : filter === 'marked' ? u.marks?.some((m) => !kind || m.kindId === kind) : true)
    && words.every((w) => `apt apto ${u.label} ${u.tenant} ${u.phone} ${b.code} ${b.name} ${b.address}`.toLowerCase().includes(w)));
  if (by !== 'place') found.sort((a, b) => {
    const [x, y] = [sorters[by](a), sorters[by](b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1);
  });
  const units = found.map((l) => l.unit);
  const spent = found.reduce((s, l) => s + l.spent, 0);
  /** Open repairs of no apartment, so this total and the one on Home and Repairs explain each other. */
  const elsewhere = (filter && filter !== 'repairs') || words.length ? 0 : data.repairs.filter((r) => r.status !== 'done' && !r.unitId && (!within || r.buildingId === within)).length;
  const allVacant = filter === 'vacant';

  const head = (id: Column, label: string, number = false) => (
    <th scope="col" className={number ? 'roll-num' : ''} aria-sort={by === id ? (down ? 'descending' : 'ascending') : undefined}>
      <button type="button" onClick={() => change(by === id ? { down: !down } : { by: id, down: highFirst.includes(id) })}>{label}{by === id && (down ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />)}</button>
    </th>
  );
  return (
    <main className="roll-page">
      <h1>{t('Apartments')}</h1>
      <p className="facts">{t('Every apartment and tenant in one list. Press the top of a column to sort by it.')}</p>
      <div className="roll-tools">
        <label className="roll-find"><Search aria-hidden /><input type="search" value={find} onChange={(e) => change({ find: e.target.value })} placeholder={t('Tenant, apartment or phone')} aria-label={t('Find in this list')} /></label>
        <select aria-label={t('Building')} value={within} onChange={(e) => change({ building: e.target.value })}>
          <option value="">{t('All buildings')}</option>
          {buildings.map((b) => <option key={b.id} value={b.id}>{codeName(b)}</option>)}
        </select>
      </div>
      <nav className="chips links states" aria-label={t('Show')}>
        {filters.map(([id, label]) => <a key={id} href={`#apartments${id && `-${id}`}`} aria-current={filter === id ? 'page' : undefined}>{t(label)}</a>)}
      </nav>
      {filter === 'marked' && kinds.length > 1 && (
        <nav className="chips links kinds" aria-label={t('Which mark')}>
          {kinds.map((k) => <a key={k.id} href={kind === k.id ? '#apartments-marked' : `#apartments-marked-${k.id}`} aria-current={kind === k.id ? 'page' : undefined}><i className="dot" style={{ background: colorOf(k).fill }} aria-hidden />{t(k.name)}</a>)}
        </nav>
      )}
      {!found.length ? <p className="empty">{filter === 'marked' && !kinds.length ? t('No apartment is marked. Open one to mark it.') : t('None right now.')}</p> : (
        <table className="roll">
          <thead><tr>
            {head('place', t('Apartment'))}{head('tenant', t('Tenant'))}{head('rent', t('Rent'), true)}{head('lease', allVacant ? t('Vacant since') : t('Lease ends'))}{head('open', t('Open repair'))}{head('spent', t('Repairs, 12 months'), true)}
          </tr>
            <tr className="roll-total">
            <th scope="row">{t('Total')}</th>
            <td>{plural(found.length, 'apartment')}{!allVacant && <small>{t('{n} vacant', { n: units.filter((u) => !u.tenant).length })}</small>}</td>
            <td className="roll-num">{!allVacant && <>{money(rentOf(units))}<small>{t('a month')}</small></>}</td>
            <td />
            <td>{plural(found.reduce((s, l) => s + l.open.length, 0), 'open repair')}{elsewhere > 0 && <small>{t('{n} more for whole buildings', { n: elsewhere })}</small>}</td>
            <td className="roll-num">{money(Math.round(spent))}</td>
          </tr></thead>
          <tbody>
            {found.slice(0, most).map(({ unit: u, building: b, open, spent: cost }) => {
              const since = vacantSince(u);
              const urgent = open.some((r) => r.urgent);
              return (
                <tr key={u.id} className={u.tenant ? '' : 'is-vacant'} onClick={(e) => { if (!(e.target as Element).closest('a')) go(`unit-${u.id}`); }}>
                  <th scope="row"><a href={`#unit-${u.id}`} title={codeName(b)}>{b.code ? <span className="b-code">{b.code}</span> : <small>{b.name}</small>}<b>{u.label}</b></a></th>
                  <td>{u.tenant ? <>{u.tenant}{u.phone && <small>{u.phone}</small>}</> : <span className="tag vacant">{t('Vacant')}</span>}{marksOf(data, u).map((m) => <span key={m.id} className="roll-mark" title={m.reason}><MarkTag kind={m.kind} /></span>)}</td>
                  <td className="roll-num">{u.rent !== null && money(Math.round(u.rent))}</td>
                  <td>{u.tenant ? u.leaseEndsOn && <>{leaseShown(u)}{leaseEnding(u) && <small className="bad">{relative(u.leaseEndsOn)}</small>}</> : since ? <>{!allVacant && <small>{t('Vacant since')}</small>}{showDay(since)}</> : allVacant && <small>{t('Not on file')}</small>}</td>
                  <td>{open.length > 0 && <a href={`#repair-${open[0].id}`}><span className={`tag ${urgent ? 'urgent' : 'repair'}`}>{titleShown(open[0].title)}{open.length > 1 && ` +${open.length - 1}`}</span></a>}</td>
                  <td className="roll-num">{cost > 0 && money(Math.round(cost))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {found.length > most && <p className="roll-more"><button onClick={() => setMost(most + STEP * 2)}>{t('Show more')}</button> <span className="facts">{t('Showing {n} of {all}. The totals count all of them.', { n: most, all: found.length })}</span></p>}
    </main>
  );
}
