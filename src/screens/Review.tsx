import { useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, Download, HardHat, Images } from 'lucide-react';
import type { Data, Repair } from '@/data/types';
import { money, plural, showDay, today } from '@/lib/dates';
import { byLabel, byName, costOf, unitName } from '@/lib/logic';
import { zipShots } from '@/lib/photoFiles';
import { REPAIR_TYPES } from '@/lib/repairTypes';
import {
  allShots, ENOUGH, PERIODS, pickShots, readReview, reviewAddress, reviewBuildings, reviewUnits, reviewWorkers, sameName,
  type BuildingRow, type Cell, type Figure, type PhotoKind, type ReviewPick, type Shot, type Verdict, type WorkerRow,
} from '@/lib/review';
import { go } from '@/lib/route';
import { repairDay } from '@/lib/timeline';
import { Back, Dialog, Status } from '@/ui/bits';
import { KindIcon, typeIcons } from '@/ui/kind';
import './review.css';

type Props = { data: Data; pick: ReviewPick; set: (more: Partial<ReviewPick>) => void };

const kindNames: Record<PhotoKind, string> = { before: 'Before', after: 'After', receipt: 'Receipt' };
const periodNames: Record<number, string> = { 0: 'Any time', 1: 'Last month', 3: 'Last 3 months', 12: 'Last 12 months', 36: 'Last 3 years' };
const typeName = (id: string) => REPAIR_TYPES.find((t) => t.id === id)?.label ?? '';

/** Photos and receipts, workers and buildings, side by side. Only the office gets here. */
export function Review({ data, route }: { data: Data; route: string }) {
  const pick = readReview(route);
  const set = (more: Partial<ReviewPick>) => go(reviewAddress({ ...pick, ...more }));
  const tab = (id: ReviewPick['tab']) => ({ href: `#${reviewAddress({ tab: id })}`, 'aria-current': pick.tab === id ? ('page' as const) : undefined });
  return (
    <main className="review">
      <h1>Review</h1>
      <nav className="chips links" aria-label="What to review">
        <a {...tab('photos')}><Images /> Photos</a>
        <a {...tab('workers')}><HardHat /> Workers</a>
        <a {...tab('buildings')}><Building2 /> Buildings</a>
      </nav>
      {pick.tab === 'photos' ? <PhotoWall data={data} pick={pick} set={set} /> : pick.tab === 'workers' ? <Workers data={data} pick={pick} set={set} /> : <Buildings data={data} pick={pick} set={set} />}
    </main>
  );
}

function Period({ pick, set }: Omit<Props, 'data'>) {
  const exact = pick.from || pick.to;
  return (
    <select aria-label="Period" value={exact ? 'exact' : pick.months} onChange={(e) => set({ months: Number(e.target.value), from: '', to: '' })}>
      {exact && <option value="exact">{[pick.from && `From ${showDay(pick.from)}`, pick.to && `${pick.from ? 'to' : 'Until'} ${showDay(pick.to)}`].filter(Boolean).join(' ')}</option>}
      {PERIODS.map((m) => <option key={m} value={m}>{periodNames[m]}</option>)}
    </select>
  );
}

const TypePick = ({ pick, set }: Omit<Props, 'data'>) => (
  <select aria-label="Kind of repair" value={pick.type} onChange={(e) => set({ type: e.target.value as ReviewPick['type'] })}>
    <option value="">All kinds of repairs</option>
    {REPAIR_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
  </select>
);

// Photos and receipts

const PAGE = 60;
const MOST_FILES = 500;

function PhotoWall({ data, pick, set }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const all = allShots(data);
  const found = pickShots(all, pick);
  const shots = pick.kind ? found.filter((s) => s.kind === pick.kind) : found;
  const count = (kind: PhotoKind) => found.filter((s) => s.kind === kind).length;
  const shown = shots.slice(0, limit);
  const months = [...new Set(shown.map((s) => s.photo.on.slice(0, 7)))];
  // Only what has photos can be picked, and what is picked already stays in the list.
  const buildings = data.buildings.filter((b) => b.id === pick.building || all.some((s) => s.repair.buildingId === b.id)).sort(byName);
  const units = data.units.filter((u) => u.buildingId === pick.building && (u.id === pick.unit || all.some((s) => s.repair.unitId === u.id))).sort(byLabel);
  const workers = new Map<string, string>();
  for (const name of [...all.map((s) => s.worker), pick.worker]) if (name.trim() && !workers.has(sameName(name))) workers.set(sameName(name), name.trim());
  const narrowed = pick.building || pick.unit || pick.worker || pick.type || pick.months || pick.from || pick.to;
  const kinds: [PhotoKind | '', string][] = [['', `All ${found.length}`], ['before', `Before ${count('before')}`], ['after', `After ${count('after')}`], ['receipt', `Receipts ${count('receipt')}`]];

  if (!all.length) return <p className="empty">No photos yet. Those from managers and workers show up here by themselves.</p>;
  return (
    <>
      <div className="picks">
        <select aria-label="Building" value={pick.building} onChange={(e) => set({ building: e.target.value, unit: '' })}>
          <option value="">All buildings</option>
          {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {pick.building && (
          <select aria-label="Apartment" value={pick.unit} onChange={(e) => set({ unit: e.target.value })}>
            <option value="">All apartments</option>
            <option value="whole">Whole building</option>
            {units.map((u) => <option key={u.id} value={u.id}>Apt {u.label}</option>)}
          </select>
        )}
        <select aria-label="Worker" value={sameName(pick.worker)} onChange={(e) => set({ worker: workers.get(e.target.value) ?? '' })}>
          <option value="">All workers</option>
          {[...workers].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <TypePick pick={pick} set={set} />
        <Period pick={pick} set={set} />
      </div>
      <div className="kinds">
        <div className="ranges" role="group" aria-label="Which photos">
          {kinds.map(([id, label]) => <button key={id} aria-pressed={pick.kind === id} onClick={() => set({ kind: id })}>{label}</button>)}
        </div>
        {narrowed ? <button className="quiet" onClick={() => go(reviewAddress({ tab: 'photos', kind: pick.kind }))}>Clear filters</button> : null}
        {shots.length > 0 && <GetFiles shots={shots} />}
      </div>
      {!shots.length && <p className="empty">No {pick.kind === 'receipt' ? 'receipts' : 'photos'} match this.</p>}
      {months.map((month) => (
        <section className="month" key={month}>
          <h2>{new Date(`${month}-15T12:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
          <ul className="wall">
            {shown.map((s, i) => s.photo.on.startsWith(month) && (
              <li key={s.photo.id}>
                <button onClick={() => setOpen(i)}>
                  <span className="shot"><img src={s.photo.url} alt="" loading="lazy" /><span className={`tag kind-${s.kind}`}>{kindNames[s.kind]}</span></span>
                  <b>{s.repair.title}</b>
                  <small>{s.building?.name}, {unitName(data, s.repair.unitId)}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {shots.length > limit && <button className="more" onClick={() => setLimit(limit + PAGE)}>Show older photos</button>}
      {open !== null && shots[open] && <BigPhoto data={data} shots={shots} all={all} at={open} onAt={setOpen} />}
    </>
  );
}

/** One picture with its story, and the other pictures of the same job under it. */
function BigPhoto({ data, shots, all, at, onAt }: { data: Data; shots: Shot[]; all: Shot[]; at: number; onAt: (at: number | null) => void }) {
  const [other, setOther] = useState<Shot | null>(null);
  const s = other ?? shots[at];
  const order = { before: 0, after: 1, receipt: 2 };
  const same = all.filter((x) => x.repair.id === s.repair.id).sort((a, b) => order[a.kind] - order[b.kind] || a.photo.on.localeCompare(b.photo.on));
  const move = (to: number) => { setOther(null); onAt(to); };
  const cost = costOf(s.repair);
  return (
    <Dialog title={s.repair.title} onClose={() => onAt(null)}>
      <div className="big-photo" onKeyDown={(e) => { if (e.key === 'ArrowLeft' && at > 0) move(at - 1); if (e.key === 'ArrowRight' && at < shots.length - 1) move(at + 1); }}>
        <img className="full" src={s.photo.url} alt={`${kindNames[s.kind]}, ${showDay(s.photo.on)}`} />
        <div className="turn">
          <button className="icon" aria-label="Previous photo" disabled={at === 0} onClick={() => move(at - 1)}><ChevronLeft /></button>
          <span aria-live="polite"><b>{kindNames[s.kind]}</b>, {showDay(s.photo.on)}</span>
          <button className="icon" aria-label="Next photo" disabled={at === shots.length - 1} onClick={() => move(at + 1)}><ChevronRight /></button>
        </div>
        {same.length > 1 && (
          <div className="strip" role="group" aria-label="Photos of the same repair">
            {same.map((x) => <button key={x.photo.id} aria-pressed={x.photo.id === s.photo.id} onClick={() => setOther(x)}><img src={x.photo.url} alt="" /><small>{kindNames[x.kind]}</small></button>)}
          </div>
        )}
        <p>{s.building?.name}, {unitName(data, s.repair.unitId)}{s.worker && `. Worker: ${s.worker}`}{cost !== null && `. Material: ${money(cost)}`}.</p>
        {s.repair.workDone && <p className="facts">{s.repair.workDone}</p>}
        <a className="button" href={`#repair-${s.repair.id}`}>Open this repair</a>
      </div>
    </Dialog>
  );
}

/** Everything on screen as one file, with folders by building and apartment and a list for Excel. */
function GetFiles({ shots }: { shots: Shot[] }) {
  const [at, setAt] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const many = shots.length > MOST_FILES;
  const get = async () => {
    setSaid('');
    setAt(0);
    try {
      const { file, missed } = await zipShots(shots, setAt);
      if (missed === shots.length) setSaid('The photos could not be fetched. Try again.');
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = `StateWide photos ${today()}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
        if (missed) setSaid(`${plural(missed, 'photo')} could not be fetched and ${missed === 1 ? 'is' : 'are'} not in the file.`);
      }
    } catch {
      setSaid('The download did not work. Try again with fewer photos.');
    }
    setAt(null);
  };
  return (
    <span className="get">
      <button disabled={at !== null || many} onClick={() => void get()}><Download /> {at !== null ? `Getting ${at + 1} of ${shots.length}` : `Download ${shots.length === 1 ? 'this photo' : `these ${shots.length}`}`}</button>
      {many && <small>Pick a building or a shorter time to download {MOST_FILES} or fewer.</small>}
      {said && <small role="alert" className="bad">{said}</small>}
    </span>
  );
}

// Workers

const showDays = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${n === 1 ? 'day' : 'days'}`;
const showHours = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${n === 1 ? 'hour' : 'hours'}`;
const figures: { id: Figure; name: string; show: (n: number) => string; more: string; less: string }[] = [
  { id: 'days', name: 'Days to finish', show: showDays, more: 'Slower', less: 'Faster' },
  { id: 'hours', name: 'Hours on a job', show: showHours, more: 'Longer', less: 'Shorter' },
  { id: 'cost', name: 'Material on a job', show: (n) => money(Math.round(n)), more: 'Costs more', less: 'Costs less' },
];

/** Says it in a word, and only when it is more than chance. */
const Mark = ({ verdict, more, less }: { verdict: Verdict; more: string; less: string }) =>
  verdict === 'more' ? <span className="tag worse">{more}</span> : verdict === 'less' ? <span className="tag new">{less}</span> : null;

const backWords = { more: 'More often', less: 'Less often' };

function Workers({ data, pick, set }: Props) {
  const { rows, unnamed } = reviewWorkers(data, pick, pick.type);
  const one = pick.worker ? rows.find((r) => sameName(r.name) === sameName(pick.worker)) : undefined;
  const filters = <div className="picks"><TypePick pick={pick} set={set} /><Period pick={pick} set={set} /></div>;
  if (pick.worker) {
    return (
      <>
        <div><Back href={reviewAddress({ ...pick, worker: '' })}>All workers</Back></div>
        <h2 className="who-name">{one?.name ?? pick.worker}</h2>
        {filters}
        {one ? <OneWorker key={one.name} data={data} row={one} pick={pick} /> : <p className="empty">No finished jobs in this time.</p>}
      </>
    );
  }
  return (
    <>
      {filters}
      {!rows.length ? <p className="empty">No finished jobs in this time.</p> : (
        <div className="scroll">
          <table className="people">
            <thead><tr><th scope="col">Worker</th><th scope="col">Jobs</th><th scope="col">Came back</th>{figures.map((f) => <th scope="col" key={f.id}>{f.name}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <th scope="row"><a href={`#${reviewAddress({ ...pick, worker: r.name })}`}>{r.name}</a></th>
                  <td data-name="Jobs">{r.jobs.length}{r.jobs.length < ENOUGH && <small>Too few to judge</small>}</td>
                  <td data-name="Came back"><span>{r.cameBack}</span> <Mark verdict={r.back} {...backWords} /></td>
                  {figures.map((f) => {
                    const { typical, verdict } = r.figures[f.id];
                    return <td key={f.id} data-name={f.name}><span className={typical === null ? 'unknown' : ''}>{typical === null ? 'Not known' : f.show(typical)}</span> <Mark verdict={verdict} more={f.more} less={f.less} /></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="facts how">Each worker is held against others doing the same kind of repair. A word such as “Faster” shows only when the difference is clear and not just luck. “Came back” means the job was not fixed the first time or had to be opened again.{unnamed > 0 && ` ${plural(unnamed, 'finished job')} without a worker’s name ${unnamed === 1 ? 'is' : 'are'} left out.`}</p>
    </>
  );
}

const SHORT = 8;

function OneWorker({ data, row, pick }: { data: Data; row: WorkerRow; pick: ReviewPick }) {
  const [all, setAll] = useState(false);
  const [onlyBack, setOnlyBack] = useState(false);
  const list = onlyBack ? row.jobs.filter((j) => j.cameBack) : row.jobs;
  const than = (v: Verdict, word: string) => (v === 'few' ? 'Too few jobs like others’ to judge' : v === 'usual' ? 'About the same as others' : `${word} than others`);
  return (
    <>
      <dl className="numbers">
        <div><dt>Jobs</dt><dd>{row.jobs.length}</dd><small>{row.types.slice(0, 2).map((t) => `${t.count} ${typeName(t.type).toLowerCase()}`).join(', ')}</small></div>
        <div><dt>Came back</dt><dd>{row.cameBack}</dd><small>{than(row.back, row.back === 'more' ? backWords.more : backWords.less)}</small></div>
        {figures.map((f) => {
          const { typical, verdict } = row.figures[f.id];
          return <div key={f.id}><dt>{f.name}</dt><dd>{typical === null ? 'Not known' : f.show(typical)}</dd><small>{typical === null ? 'Not written down' : than(verdict, verdict === 'more' ? f.more : f.less)}</small></div>;
        })}
      </dl>
      <div className="title jobs-head">
        <h2>Jobs</h2>
        <a className="button" href={`#${reviewAddress({ tab: 'photos', worker: row.name, type: pick.type, months: pick.months, from: pick.from, to: pick.to })}`}><Images /> Photos</a>
      </div>
      {row.cameBack > 0 && <label className="check"><input type="checkbox" checked={onlyBack} onChange={(e) => setOnlyBack(e.target.checked)} /> Only what came back</label>}
      <ul className="rows">
        {(all ? list : list.slice(0, SHORT)).map((j, i) => (
          <li key={`${j.repair.id}-${i}`}>
            <a href={`#repair-${j.repair.id}`}>
              <KindIcon title={j.repair.title} type={j.repair.type} />
              <span className="grow">
                <b>{j.repair.title}</b>
                <small>{showDay(j.on)}. {data.buildings.find((b) => b.id === j.repair.buildingId)?.name}, {unitName(data, j.repair.unitId)}.{j.why && ` ${j.why}`}</small>
              </span>
              {j.cameBack ? <span className="tag worse">Came back</span> : j.cost !== null && <span className="num">{money(j.cost)}</span>}
            </a>
          </li>
        ))}
      </ul>
      {list.length > SHORT && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </>
  );
}

// Buildings and apartments

const shortTypes = { water: 'Water', heat: 'Heat', power: 'Power', appliance: 'Appliances', door: 'Doors', shell: 'Walls, roof', other: 'Other' };

/** The clearest differences in words. */
function standing(rows: BuildingRow[]): string {
  const found = rows.flatMap((row) => row.cells.filter((c) => c.stands).map((c) => ({ row, c }))).sort((a, b) => a.c.chance - b.c.chance).slice(0, 2);
  if (!found.length) return 'No building stands out for its size';
  return found.map(({ row, c }) => `${row.building.name} had ${c.stands === 'more' ? 'more' : 'fewer'} repairs than usual for ${typeName(c.type).toLowerCase()}`).join('. ');
}

function Buildings({ data, pick, set }: Props) {
  const [open, setOpen] = useState<{ title: string; repairs: Repair[] } | null>(null);
  const [all, setAll] = useState(false);
  const rows = reviewBuildings(data, pick);
  const some = rows.some((r) => r.total.length);
  const units = reviewUnits(data, pick, pick.type);
  const says = (row: BuildingRow, c: Cell) => `${row.building.name}, ${typeName(c.type)}: ${plural(c.repairs.length, 'repair')}${c.level ? ', more than usual for its size' : ''}`;
  if (!some) return <><div className="picks"><Period pick={pick} set={set} /></div><p className="empty">No repairs in this time.</p></>;
  return (
    <>
      <div className="picks"><Period pick={pick} set={set} /></div>
      <h2 className="says">{rows.length > 1 ? standing(rows) : 'With one more building there is something to compare'}</h2>
      <div className="scroll">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">Building</th>
              {REPAIR_TYPES.map((t) => { const Icon = typeIcons[t.id]; return <th scope="col" key={t.id}><span className={`type-${t.id}`}><Icon aria-hidden /> {shortTypes[t.id]}</span></th>; })}
              <th scope="col">All</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.building.id}>
                <th scope="row"><a href={`#building-${row.building.id}-compare`}>{row.building.name}<small>{plural(row.size, 'apartment')}</small></a></th>
                {row.cells.map((c) => (
                  <td key={c.type}>
                    {c.repairs.length ? <button className={`level-${c.level}`} aria-label={says(row, c)} title={says(row, c)} onClick={() => setOpen({ title: `${row.building.name}: ${typeName(c.type)}`, repairs: c.repairs })}>{c.repairs.length}</button> : <span className="zero">0</span>}
                  </td>
                ))}
                <td><b>{row.total.length}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="key"><span><i className="level-1" /><i className="level-2" /><i className="level-3" /> The darker, the more repairs for a building of its size</span></p>

      <div className="title again"><h2>Apartments with the most repairs</h2><div className="picks"><TypePick pick={pick} set={set} /></div></div>
      {!units.length && <p className="empty">No apartment had more than one in this time.</p>}
      <ul className="rows">
        {(all ? units : units.slice(0, SHORT)).map((u) => {
          const cost = u.repairs.reduce((sum, r) => sum + (costOf(r) ?? 0), 0);
          return (
            <li key={u.unit.id}>
              <a href={`#unit-${u.unit.id}`}>
                <span className="kind apt">{u.unit.label}</span>
                <span className="grow"><b>{u.building.name}</b><small>{u.types.map((t) => `${t.count} ${typeName(t.type).toLowerCase()}`).join(', ')}{cost > 0 && `. ${money(Math.round(cost))} in material`}</small></span>
                <span className="num">{plural(u.repairs.length, 'repair')}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {units.length > SHORT && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${units.length}`}</button>}
      {open && (
        <Dialog title={open.title} onClose={() => setOpen(null)}>
          <ul className="rows">
            {[...open.repairs].sort((a, b) => repairDay(b).localeCompare(repairDay(a))).map((r) => (
              <li key={r.id}><a href={`#repair-${r.id}`}><span className="grow"><b>{r.title}</b><small>{showDay(repairDay(r))}. {unitName(data, r.unitId)}{r.worker && `. ${r.worker}`}</small></span>{r.status !== 'done' ? <Status repair={r} /> : costOf(r) !== null && <span className="num">{money(costOf(r)!)}</span>}</a></li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  );
}
