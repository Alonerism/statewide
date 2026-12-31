import { useEffect, useState } from 'react';
import { Building2, ChevronLeft, ChevronRight, Download, HardHat, Images } from 'lucide-react';
import type { Building, Data, Repair } from '@/data/types';
import { money, plural, showDay, today } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { byLabel, costOf, unitName } from '@/lib/logic';
import { currentLanguage, say, t } from '@/lib/language';
import { zipShots } from '@/lib/photoFiles';
import { REPAIR_TYPES } from '@/lib/repairTypes';
import {
  albumsOf, allShots, byCode, ENOUGH, PERIODS, pickShots, readReview, reviewAddress, reviewBuildings, reviewUnits, reviewWorkers, sameName, withCode,
  type BuildingRow, type Cell, type Figure, type PhotoKind, type ReviewPick, type Shot, type Verdict, type WorkerRow,
} from '@/lib/review';
import { go } from '@/lib/route';
import { repairDay } from '@/lib/timeline';
import { Back, Dialog, Status } from '@/ui/bits';
import { KindIcon, typeIcons } from '@/ui/kind';
import './review.css';

type Props = { data: Data; pick: ReviewPick; set: (more: Partial<ReviewPick>) => void };

const kindNames: Record<PhotoKind, string> = { before: say('Before'), after: say('After'), receipt: say('Receipt') };
const periodNames: Record<number, string> = { 0: say('Any time'), 1: say('Last month'), 3: say('Last 3 months'), 12: say('Last 12 months'), 36: say('Last 3 years') };
const typeName = (id: string) => t(REPAIR_TYPES.find((x) => x.id === id)?.label ?? '');
/** For the middle of a sentence. */
const typeWords = (id: string) => typeName(id).toLowerCase();

/** Photos and receipts, workers and buildings, side by side. Only the office gets here. */
export function Review({ data, route }: { data: Data; route: string }) {
  const pick = readReview(route);
  // One worker's page is another page, and starts at its top.
  const person = pick.tab === 'workers' ? pick.worker : '';
  useEffect(() => { scrollTo(0, 0); }, [person]);
  const set = (more: Partial<ReviewPick>) => go(reviewAddress({ ...pick, ...more }));
  const tab = (id: ReviewPick['tab']) => ({ href: `#${reviewAddress({ tab: id })}`, 'aria-current': pick.tab === id ? ('page' as const) : undefined });
  return (
    <main className="review">
      <h1>{t('Review')}</h1>
      <nav className="chips links" aria-label={t('What to review')}>
        <a {...tab('buildings')}><Building2 /> {t('Buildings')}</a>
        <a {...tab('photos')}><Images /> {t('Photos')}</a>
        <a {...tab('workers')}><HardHat /> {t('Workers')}</a>
      </nav>
      {pick.tab === 'photos' ? <PhotoWall data={data} pick={pick} set={set} /> : pick.tab === 'workers' ? <Workers data={data} pick={pick} set={set} /> : <Buildings data={data} pick={pick} set={set} />}
    </main>
  );
}

const Named = ({ building: b }: { building: Building | undefined }) => <>{b?.code && <span className="code">{b.code}</span>} {b?.name}</>;

function Period({ pick, set }: Omit<Props, 'data'>) {
  const exact = pick.from || pick.to;
  return (
    <select aria-label={t('Period')} value={exact ? 'exact' : pick.months} onChange={(e) => set({ months: Number(e.target.value), from: '', to: '' })}>
      {exact && <option value="exact">{pick.from && pick.to ? t('{from} to {to}#days', { from: showDay(pick.from), to: showDay(pick.to) }) : pick.from ? t('Since {day}', { day: showDay(pick.from) }) : t('Until {day}', { day: showDay(pick.to) })}</option>}
      {PERIODS.map((m) => <option key={m} value={m}>{t(periodNames[m])}</option>)}
    </select>
  );
}

const TypePick = ({ pick, set }: Omit<Props, 'data'>) => (
  <select aria-label={t('Kind of repair')} value={pick.type} onChange={(e) => set({ type: e.target.value as ReviewPick['type'] })}>
    <option value="">{t('All kinds of repairs')}</option>
    {REPAIR_TYPES.map((x) => <option key={x.id} value={x.id}>{typeName(x.id)}</option>)}
  </select>
);

// Photos and receipts

const PAGE = 60;
/** One row for each building. The rest is a click away. */
const ROW = 8;
const MOST_FILES = 500;

function PhotoWall({ data, pick, set }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const all = allShots(data);
  const found = pickShots(all, pick);
  const shots = pick.kind ? found.filter((s) => s.kind === pick.kind) : found;
  const count = (kind: PhotoKind) => found.filter((s) => s.kind === kind).length;
  const albums = albumsOf(shots, pick.building !== '');
  /** In the order on the screen, so the arrows in the big picture follow it. */
  const ordered = pick.by === 'date' ? shots : albums.flatMap((a) => a.shots);
  const at = new Map(ordered.map((s, i) => [s, i]));
  const months = [...new Set(shots.slice(0, limit).map((s) => s.photo.on.slice(0, 7)))];
  const openBuilding = (building: string) => { set({ building, unit: '' }); scrollTo(0, 0); };
  // Only what has photos can be picked, and what is picked already stays in the list.
  const buildings = data.buildings.filter((b) => b.id === pick.building || all.some((s) => s.repair.buildingId === b.id)).sort(byCode);
  const units = data.units.filter((u) => u.buildingId === pick.building && (u.id === pick.unit || all.some((s) => s.repair.unitId === u.id))).sort(byLabel);
  const workers = new Map<string, string>();
  for (const name of [...all.map((s) => s.worker), pick.worker]) if (name.trim() && !workers.has(sameName(name))) workers.set(sameName(name), name.trim());
  const narrowed = pick.building || pick.unit || pick.worker || pick.type || pick.months || pick.from || pick.to;
  const wall = (list: Shot[], under: (s: Shot) => string, row = false) => (
    <ul className={`photo-wall ${row ? 'row' : ''}`}>
      {list.map((s) => (
        <li key={s.photo.id}>
          <button title={titleShown(s.repair.title)} onClick={() => setOpen(at.get(s)!)}>
            <span className="shot"><img src={s.photo.url} alt="" loading="lazy" /><span className={`tag kind-${s.kind}`}>{t(kindNames[s.kind])}</span></span>
            <b>{titleShown(s.repair.title)}</b>
            <small>{under(s)}</small>
          </button>
        </li>
      ))}
    </ul>
  );
  const kinds: [PhotoKind | '', string][] = [['', `${t('All#photos')} ${found.length}`], ['before', `${t('Before')} ${count('before')}`], ['after', `${t('After')} ${count('after')}`], ['receipt', `${t('Receipts')} ${count('receipt')}`]];

  if (!all.length) return <p className="empty">{t('No photos yet. Those from managers and workers show up here by themselves.')}</p>;
  return (
    <>
      <div className="picks five">
        <select aria-label={t('Building')} value={pick.building} onChange={(e) => set({ building: e.target.value, unit: '' })}>
          <option value="">{t('All buildings')}</option>
          {buildings.map((b) => <option key={b.id} value={b.id}>{withCode(b)}</option>)}
        </select>
        <select aria-label={t('Apartment')} value={pick.unit} disabled={!pick.building} onChange={(e) => set({ unit: e.target.value })}>
          <option value="">{t('All apartments')}</option>
          <option value="whole">{t('Whole building')}</option>
          {units.map((u) => <option key={u.id} value={u.id}>{t('Apt {label}', { label: u.label })}</option>)}
        </select>
        <select aria-label={t('Worker')} value={sameName(pick.worker)} onChange={(e) => set({ worker: workers.get(e.target.value) ?? '' })}>
          <option value="">{t('All workers')}</option>
          {[...workers].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <TypePick pick={pick} set={set} />
        <Period pick={pick} set={set} />
      </div>
      <div className="kinds">
        <div className="ranges" role="group" aria-label={t('Which photos')}>
          {kinds.map(([id, label]) => <button key={id} aria-pressed={pick.kind === id} onClick={() => set({ kind: id })}>{label}</button>)}
        </div>
        <button className={`quiet ${narrowed ? '' : 'away'}`} onClick={() => go(reviewAddress({ tab: 'photos', kind: pick.kind, by: pick.by }))}>{t('Clear filters')}</button>
        <GetFiles shots={ordered} />
      </div>
      <div className="sorting">
        <p className="facts">{shots.length ? plural(shots.length, 'photo') : pick.kind === 'receipt' ? t('No receipts match this.') : t('No photos match this.')}{shots.length > MOST_FILES && `. ${t('Download up to {n} at a time.', { n: MOST_FILES })}`}</p>
        <div className="ranges" role="group" aria-label={t('Order')}>
          <button aria-pressed={pick.by === ''} onClick={() => set({ by: '' })}>{t('By building')}</button>
          <button aria-pressed={pick.by === 'date'} onClick={() => set({ by: 'date' })}>{t('By month')}</button>
        </div>
      </div>
      {pick.by === 'date' ? months.map((month) => (
        <section className="album" key={month}>
          <header><h2>{new Date(`${month}-15T12:00`).toLocaleDateString(currentLanguage() === 'es' ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })}</h2></header>
          {wall(shots.slice(0, limit).filter((s) => s.photo.on.startsWith(month)), (s) => [unitName(data, s.repair.unitId), withCode(s.building)].join(', '))}
        </section>
      )) : pick.building ? (
        <>
          {albums.length > 0 && <div className="one-building"><Back href={reviewAddress({ ...pick, building: '', unit: '' })}>{t('All buildings')}</Back><h2><Named building={albums[0].building} /></h2></div>}
          {albums.map((a) => {
            const list = a.shots.filter((s) => at.get(s)! < limit);
            return list.length > 0 && (
              <section className="album" key={a.id}>
                <header><h3>{a.id === 'whole' ? t('Whole building') : unitName(data, a.id)}</h3><small>{plural(a.shots.length, 'photo')}</small></header>
                {wall(list, (s) => showDay(s.photo.on))}
              </section>
            );
          })}
        </>
      ) : albums.map((a) => (
        <section className="album" key={a.id}>
          <header>
            <h2><Named building={a.building} /></h2>
            <button className="quiet" onClick={() => openBuilding(a.id)}>{t('See all {n}', { n: a.shots.length })} <ChevronRight /></button>
          </header>
          {wall(a.shots.slice(0, ROW), (s) => `${unitName(data, s.repair.unitId)}, ${showDay(s.photo.on, false)}`, true)}
        </section>
      ))}
      {(pick.by === 'date' || pick.building) && shots.length > limit && <button className="more" onClick={() => setLimit(limit + PAGE)}>{pick.by === 'date' ? t('Show older photos') : t('Show more photos')}</button>}
      {open !== null && ordered[open] && <BigPhoto data={data} shots={ordered} all={all} at={open} onAt={setOpen} />}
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
    <Dialog title={titleShown(s.repair.title)} onClose={() => onAt(null)}>
      <div className="big-photo" onKeyDown={(e) => { if (e.key === 'ArrowLeft' && at > 0) move(at - 1); if (e.key === 'ArrowRight' && at < shots.length - 1) move(at + 1); }}>
        <img className="full" src={s.photo.url} alt={`${t(kindNames[s.kind])}, ${showDay(s.photo.on)}`} />
        <div className="turn">
          <button className="icon" aria-label={t('Previous photo')} disabled={at === 0} onClick={() => move(at - 1)}><ChevronLeft /></button>
          <span aria-live="polite"><b>{t(kindNames[s.kind])}</b>, {showDay(s.photo.on)}</span>
          <button className="icon" aria-label={t('Next photo')} disabled={at === shots.length - 1} onClick={() => move(at + 1)}><ChevronRight /></button>
        </div>
        {same.length > 1 && (
          <div className="strip" role="group" aria-label={t('Photos of the same repair')}>
            {same.map((x) => <button key={x.photo.id} aria-pressed={x.photo.id === s.photo.id} onClick={() => setOther(x)}><img src={x.photo.url} alt="" /><small>{t(kindNames[x.kind])}</small></button>)}
          </div>
        )}
        <p>{withCode(s.building)}, {unitName(data, s.repair.unitId)}{s.worker && `. ${t('Worker')}: ${s.worker}`}{cost !== null && `. ${t('Material')}: ${money(cost)}`}.</p>
        {s.repair.workDone && <p className="facts">{s.repair.workDone}</p>}
        <a className="button" href={`#repair-${s.repair.id}`}>{t('Open this repair')}</a>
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
      if (missed === shots.length) setSaid(t('The photos could not be fetched. Try again.'));
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = `StateWide photos ${today()}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
        if (missed) setSaid(t('Not in the file, because they could not be fetched: {photos}', { photos: plural(missed, 'photo') }));
      }
    } catch {
      setSaid(t('The download did not work. Try again with fewer photos.'));
    }
    setAt(null);
  };
  return (
    <span className="get">
      <button disabled={at !== null || many || !shots.length} onClick={() => void get()}><Download /> {at !== null ? t('Getting {n} of {all}', { n: at + 1, all: shots.length }) : t('Download these {n}', { n: shots.length })}</button>
      {said && <small role="alert" className="bad">{said}</small>}
    </span>
  );
}

// Workers

const tenths = (n: number) => Math.round(n * 10) / 10;
const showDays = (n: number) => plural(tenths(n), 'day');
const showHours = (n: number) => plural(tenths(n), 'hour');
const figures: { id: Figure; name: string; show: (n: number) => string; more: string; less: string }[] = [
  { id: 'days', name: say('Days to finish'), show: showDays, more: say('Slower'), less: say('Faster') },
  { id: 'hours', name: say('Hours on a job'), show: showHours, more: say('Longer'), less: say('Shorter') },
  { id: 'cost', name: say('Material on a job'), show: (n) => money(Math.round(n)), more: say('Costs more'), less: say('Costs less') },
];

/** Says it in a word, and only when it is more than chance. */
const Mark = ({ verdict, more, less }: { verdict: Verdict; more: string; less: string }) =>
  verdict === 'more' ? <span className="tag worse">{t(more)}</span> : verdict === 'less' ? <span className="tag new">{t(less)}</span> : null;

const backWords = { more: say('More often'), less: say('Less often') };

function Workers({ data, pick, set }: Props) {
  const { rows, unnamed } = reviewWorkers(data, pick, pick.type);
  const one = pick.worker ? rows.find((r) => sameName(r.name) === sameName(pick.worker)) : undefined;
  const filters = <div className="picks"><TypePick pick={pick} set={set} /><Period pick={pick} set={set} /></div>;
  if (pick.worker) {
    return (
      <>
        <div><Back href={reviewAddress({ ...pick, worker: '' })}>{t('All workers')}</Back></div>
        <h2 className="who-name">{one?.name ?? pick.worker}</h2>
        {filters}
        {one ? <OneWorker key={one.name} data={data} row={one} pick={pick} /> : <p className="empty">{t('No finished jobs in this time.')}</p>}
      </>
    );
  }
  return (
    <>
      {filters}
      {!rows.length ? <p className="empty">{t('No finished jobs in this time.')}</p> : (
        <div className="scroll">
          <table className="people">
            <thead><tr><th scope="col">{t('Worker')}</th><th scope="col">{t('Jobs')}</th><th scope="col">{t('Came back')}</th>{figures.map((f) => <th scope="col" key={f.id}>{t(f.name)}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <th scope="row"><a href={`#${reviewAddress({ ...pick, worker: r.name })}`}>{r.name}</a></th>
                  <td data-name={t('Jobs')}>{r.jobs.length}{r.jobs.length < ENOUGH && <small>{t('Too few to judge')}</small>}</td>
                  <td data-name={t('Came back')}><span>{r.cameBack}</span> <Mark verdict={r.back} {...backWords} /></td>
                  {figures.map((f) => {
                    const { typical, verdict } = r.figures[f.id];
                    return <td key={f.id} data-name={t(f.name)}><span className={typical === null ? 'unknown' : ''}>{typical === null ? t('Not known') : f.show(typical)}</span> <Mark verdict={verdict} more={f.more} less={f.less} /></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="facts how">{t('Days, hours and material are those of a typical job. Each worker is held against others doing the same kind of repair. A word such as “Faster” shows only when the difference is clear and not just luck. “Came back” means the job was not fixed the first time or had to be opened again.')}{unnamed > 0 && ` ${t('Left out, because no worker’s name was written down: {jobs}.', { jobs: plural(unnamed, 'finished job') })}`}</p>
    </>
  );
}

const SHORT = 8;

function OneWorker({ data, row, pick }: { data: Data; row: WorkerRow; pick: ReviewPick }) {
  const [all, setAll] = useState(false);
  const [onlyBack, setOnlyBack] = useState(false);
  const list = onlyBack ? row.jobs.filter((j) => j.cameBack) : row.jobs;
  const than = (v: Verdict, word: string) => (v === 'few' ? t('Too few jobs like others’ to judge') : v === 'usual' ? t('About the same as others') : t('{more} than others', { more: t(word) }));
  return (
    <>
      <dl className="numbers">
        <div><dt>{t('Jobs')}</dt><dd>{row.jobs.length}</dd><small>{row.types.slice(0, 2).map((x) => `${typeName(x.type)}: ${x.count}`).join('. ')}</small></div>
        <div><dt>{t('Came back')}</dt><dd>{row.cameBack}</dd><small>{than(row.back, row.back === 'more' ? backWords.more : backWords.less)}</small></div>
        {figures.map((f) => {
          const { typical, verdict } = row.figures[f.id];
          return <div key={f.id}><dt>{t(f.name)}</dt><dd>{typical === null ? t('Not known') : f.show(typical)}</dd><small>{typical === null ? t('Not written down') : than(verdict, verdict === 'more' ? f.more : f.less)}</small></div>;
        })}
      </dl>
      <div className="title jobs-head">
        <h2>{t('Jobs')}</h2>
        <a className="button" href={`#${reviewAddress({ tab: 'photos', worker: row.name, type: pick.type, months: pick.months, from: pick.from, to: pick.to })}`}><Images /> {t('Photos')}</a>
      </div>
      {row.cameBack > 0 && <label className="check"><input type="checkbox" checked={onlyBack} onChange={(e) => setOnlyBack(e.target.checked)} /> {t('Only what came back')}</label>}
      <ul className="rows">
        {(all ? list : list.slice(0, SHORT)).map((j, i) => (
          <li key={`${j.repair.id}-${i}`}>
            <a href={`#repair-${j.repair.id}`}>
              <KindIcon title={j.repair.title} type={j.repair.type} />
              <span className="grow">
                <b>{titleShown(j.repair.title)}</b>
                <small>{showDay(j.on)}. {withCode(data.buildings.find((b) => b.id === j.repair.buildingId))}, {unitName(data, j.repair.unitId)}.{j.why && ` ${t(j.why)}`}</small>
              </span>
              {j.cameBack ? <span className="tag worse">{t('Came back')}</span> : j.cost !== null && <span className="num">{money(j.cost)}</span>}
            </a>
          </li>
        ))}
      </ul>
      {list.length > SHORT && <button className="quiet" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: list.length })}</button>}
    </>
  );
}

// Buildings and apartments

const shortTypes = { water: say('Water'), heat: say('Heat'), power: say('Power'), appliance: say('Appliances'), door: say('Doors'), shell: say('Walls, roof'), other: say('Other') };

/** The clearest differences in words. */
function standing(rows: BuildingRow[]): string {
  const found = rows.flatMap((row) => row.cells.filter((c) => c.stands).map((c) => ({ row, c }))).sort((a, b) => a.c.chance - b.c.chance).slice(0, 2);
  if (!found.length) return t('No building stands out for its size');
  return found.map(({ row, c }) => (c.stands === 'more' ? t('{building} had more repairs than usual: {kind}', { building: withCode(row.building), kind: typeWords(c.type) }) : t('{building} had fewer repairs than usual: {kind}', { building: withCode(row.building), kind: typeWords(c.type) }))).join('. ');
}

function Buildings({ data, pick, set }: Props) {
  const [open, setOpen] = useState<{ title: string; repairs: Repair[] } | null>(null);
  const [all, setAll] = useState(false);
  const rows = reviewBuildings(data, pick);
  const some = rows.some((r) => r.total.length);
  const units = reviewUnits(data, pick, pick.type);
  const says = (row: BuildingRow, c: Cell) => `${withCode(row.building)}, ${typeName(c.type)}: ${plural(c.repairs.length, 'repair')}${c.level ? `, ${t('more than usual for its size')}` : ''}`;
  if (!some) return <><div className="picks"><Period pick={pick} set={set} /></div><p className="empty">{t('No repairs in this time.')}</p></>;
  return (
    <>
      <div className="picks"><Period pick={pick} set={set} /></div>
      <h2 className="says">{rows.length > 1 ? standing(rows) : t('With one more building there is something to compare')}</h2>
      <div className="scroll">
        <table className="grid">
          <thead>
            <tr>
              <th scope="col">{t('Building')}</th>
              {REPAIR_TYPES.map((x) => { const Icon = typeIcons[x.id]; return <th scope="col" key={x.id}><span className={`type-${x.id}`}><Icon aria-hidden /> {t(shortTypes[x.id])}</span></th>; })}
              <th scope="col">{t('All#total')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.building.id}>
                <th scope="row"><a href={`#building-${row.building.id}-compare`}><span><Named building={row.building} /></span><small>{plural(row.size, 'apartment')}</small></a></th>
                {row.cells.map((c) => (
                  <td key={c.type}>
                    {c.repairs.length ? <button className={`level-${c.level}`} aria-label={says(row, c)} title={says(row, c)} onClick={() => setOpen({ title: `${withCode(row.building)}: ${typeName(c.type)}`, repairs: c.repairs })}>{c.repairs.length}</button> : <span className="zero">0</span>}
                  </td>
                ))}
                <td><b>{row.total.length}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="key"><span><i className="level-1" /><i className="level-2" /><i className="level-3" /> {t('The darker, the more repairs for a building of its size')}</span></p>

      <div className="title again"><h2>{t('Apartments with the most repairs')}</h2><div className="picks"><TypePick pick={pick} set={set} /></div></div>
      {!units.length && <p className="empty">{t('No apartment had more than one in this time.')}</p>}
      <ul className="rows">
        {(all ? units : units.slice(0, SHORT)).map((u) => {
          const cost = u.repairs.reduce((sum, r) => sum + (costOf(r) ?? 0), 0);
          return (
            <li key={u.unit.id}>
              <a href={`#unit-${u.unit.id}`}>
                <span className="kind apt">{u.unit.label}</span>
                <span className="grow"><b>{withCode(u.building)}</b><small>{u.types.map((x) => `${typeName(x.type)}: ${x.count}`).join('. ')}{cost > 0 && `. ${t('Material')}: ${money(Math.round(cost))}`}</small></span>
                <span className="num">{plural(u.repairs.length, 'repair')}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {units.length > SHORT && <button className="quiet" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: units.length })}</button>}
      {open && (
        <Dialog title={open.title} onClose={() => setOpen(null)}>
          <ul className="rows">
            {[...open.repairs].sort((a, b) => repairDay(b).localeCompare(repairDay(a))).map((r) => (
              <li key={r.id}><a href={`#repair-${r.id}`}><span className="grow"><b>{titleShown(r.title)}</b><small>{showDay(repairDay(r))}. {unitName(data, r.unitId)}{r.worker && `. ${r.worker}`}</small></span>{r.status !== 'done' ? <Status repair={r} /> : costOf(r) !== null && <span className="num">{money(costOf(r)!)}</span>}</a></li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  );
}
