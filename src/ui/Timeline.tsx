import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Data, Repair } from '@/data/types';
import { addMonths, money, plural, showDay, today } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { costOf, unitName } from '@/lib/logic';
import type { RepairType } from '@/lib/repairTypes';
import { firstDay, layLanes, layTicks, repairDay, type Dot } from '@/lib/timeline';
import { typeIcons } from './kind';
import './charts.css';
import { t } from '@/lib/language';

const CARD = 280;
const LISTED = 5;

function Point({ dot, data, type, width, showUnit, open, setOpen }: { dot: Dot; data: Data; type: RepairType; width: number; showUnit: boolean; open: boolean; setOpen: (open: boolean) => void }) {
  const list = [...dot.repairs].reverse();
  const many = list.length > 1;
  const pending = list.some((r) => r.status !== 'done');
  const about = (r: Repair) =>
    [r.status === 'done' ? showDay(r.doneOn!) : t('Open since {day}', { day: showDay(r.reportedOn) }), showUnit && unitName(data, r.unitId), costOf(r) !== null && money(costOf(r)!)].filter(Boolean).join(', ');
  const card = Math.min(CARD, width);
  const left = Math.min(Math.max(dot.x - card / 2, 0), width - card);
  return (
    <span
      className={`point type-${type} ${open ? 'on' : ''}`}
      style={{ left: dot.x }}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <button type="button" aria-expanded={open} onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        aria-label={many ? `${plural(list.length, 'repair')}, ${t('{from} to {to}#days', { from: showDay(repairDay(list[list.length - 1])), to: showDay(repairDay(list[0])) })}` : `${list[0].title}, ${about(list[0])}`}>
        <i className={`${many ? 'many' : ''} ${pending ? 'pending' : ''}`}>{many && list.length}</i>
        {dot.label && <span className={`name ${dot.label.side}`} style={{ maxWidth: dot.label.room }}>{dot.label.text}</span>}
      </button>
      {open && (
        <span className="tip" style={{ left: left - dot.x, width: card }}>
          <span>
            {list.slice(0, LISTED).map((r) => <a key={r.id} href={`#repair-${r.id}`}><b>{titleShown(r.title)}</b><small>{about(r)}</small></a>)}
            {list.length > LISTED && <small>{t('and {n} more in the list below', { n: list.length - LISTED })}</small>}
          </span>
        </span>
      )}
    </span>
  );
}

/** Repairs over time, a row for each type. Pressing a type keeps only that type in the list below. */
export function Timeline({ data, repairs, showUnit, type, onType }: { data: Data; repairs: Repair[]; showUnit: boolean; type: RepairType | null; onType: (type: RepairType | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [year, setYear] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const now = today();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // On a phone nothing loses focus when the page is tapped, so close the card here.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !(e.target as Element).closest?.('.point.on') && setOpen(null);
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, [open]);

  const start = firstDay(repairs, now);
  const yearAgo = addMonths(now, -12);
  const from = year ? yearAgo : start;
  const lanes = width ? layLanes(repairs, from, now, width) : [];
  const ticks = width ? layTicks(from, now, width) : [];
  return (
    <section className="timeline" aria-label={t('Repairs over time')}>
      <div className="title">
        <h2>{t('Repairs over time')}</h2>
        {start < yearAgo && (
          <div className="ranges" role="group" aria-label={t('Show')}>
            <button aria-pressed={!year} onClick={() => setYear(false)}>{t('All years')}</button>
            <button aria-pressed={year} onClick={() => setYear(true)}>{t('Last 12 months')}</button>
          </div>
        )}
      </div>
      <div className="lanes">
        <div className="lines" aria-hidden>
          <div ref={box}>{ticks.map((t) => <i key={t.text} style={{ left: t.x }} />)}</div>
        </div>
        {lanes.map((lane) => {
          const Icon = typeIcons[lane.type];
          return (
            <div key={lane.type} className={`lane type-${lane.type} ${type && type !== lane.type ? 'dim' : ''}`}>
              <button type="button" className="lane-name" aria-pressed={type === lane.type} onClick={() => onType(type === lane.type ? null : lane.type)}>
                <Icon aria-hidden /> <span>{t(lane.name)}</span> <small>{lane.count}</small>
              </button>
              <div className="track">
                {lane.dots.map((dot) => {
                  const id = dot.repairs[0].id;
                  return <Point key={id} dot={dot} data={data} type={lane.type} width={width} showUnit={showUnit} open={open === id}
                    setOpen={(on) => setOpen((was) => (on ? id : was === id ? null : was))} />;
                })}
              </div>
            </div>
          );
        })}
        <div className="axis" aria-hidden>
          <div style={{ '--w': `${width}px` } as CSSProperties}>{ticks.map((t) => <span key={t.text} style={{ left: t.x }}>{t.text}</span>)}<span className="now">{t('Today')}</span></div>
        </div>
      </div>
      <p className="key">
        {repairs.some((r) => r.status !== 'done') && <span><i className="ring" /> {t('still open')}</span>}
        {lanes.some((l) => l.dots.some((d) => d.repairs.length > 1)) && <span><i className="number">3</i> {t('several close together')}</span>}
        {type && <button className="quiet" onClick={() => onType(null)}>{t('Show every type')}</button>}
      </p>
      <p className="hidden" role="status">{t('{repairs} on the chart', { repairs: plural(lanes.reduce((n, l) => n + l.count, 0), 'repair') })}</p>
    </section>
  );
}
