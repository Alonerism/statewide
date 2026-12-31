import { useState } from 'react';
import type { Building, Data, MarkKind, Unit } from '@/data/types';
import { t } from '@/lib/language';
import { byLabel, evenRows, floors, unitLight } from '@/lib/logic';
import { colorOf, kindsUsed, marksOf, paint } from '@/lib/marks';
import { titleShown } from '@/lib/problems';
import { UnitDialog } from './UnitDialog';

/** The room for windows across the page, on the smallest computer. */
const ROOM = 840;
const GAP = 9;
const LONGEST_ROW = 16;
const MOST_ROWS = 7;
const widthFor = (units: Unit[]) => Math.max(2, ...units.map((u) => u.label.length)) * 8.5 + 10;
/** How high all the floors of a large front may get together, so the whole building is seen at once. */
const HIGHEST = 330;

/** What the colors on buildings and apartments mean. The one place that explains them. Only marks that these units have are named. */
export function Key({ data, units = data.units, children }: { data: Data; units?: Unit[]; children?: React.ReactNode }) {
  return <p className="legend">{children}<span><i className="occupied" /> {t('occupied')}</span> <span><i className="vacant-unit" /> {t('vacant')}</span> <span><i className="open" /> {t('open repair')}</span> <span><i className="urgent" /> {t('urgent')}</span> {kindsUsed(data, units).map((k) => <span key={k.id}><i style={{ background: colorOf(k).fill }} /> {t(k.name).toLowerCase()}</span>)}</p>;
}

const marked = (marks: { kind: MarkKind }[]) => (marks.length ? 'marked' : '');

/** The front of a building, one window per apartment, lit when a repair is open there. Small makes room for many buildings. */
export function Facade({ data, building, small = false }: { data: Data; building: Building; small?: boolean }) {
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = floors(units) ?? evenRows(units);
  const columns = Math.min(24, Math.max(2, ...rows.map((r) => r.length)));
  const width = small ? Math.max(2, Math.min(14, (98 - 3 * (columns - 1)) / columns)) : Math.max(6, Math.min(26, (165 - 9 * (columns - 1)) / columns));
  return (
    <div className={`facade paint-${building.color % 5} ${small ? 'small' : ''}`} style={{ '--columns': columns, '--w': `${width}px` } as React.CSSProperties} aria-hidden>
      <div className="roof"><i /><i /></div>
      <div className="wall">
        {rows.map((row, i) => <div className="floor" key={i}>{row.map((u) => { const marks = marksOf(data, u); return <span key={u.id} className={`window ${unitLight(data, u.id)} ${u.tenant ? '' : 'vacant-unit'} ${marked(marks)}`} style={paint(marks.map((m) => m.kind))} />; })}</div>)}
        <div className="street"><i /></div>
      </div>
    </div>
  );
}

/** The rows of a large front: its real floors, or else as many windows side by side as look like a building. */
export function frontRows(units: Unit[]): Unit[][] {
  const most = Math.floor(ROOM / (widthFor(units) + GAP));
  // A long floor goes in two or three rows, so its numbers stay together.
  const real = floors(units, Infinity)?.flatMap((floor) => {
    const each = Math.ceil(floor.length / Math.ceil(floor.length / Math.min(most, LONGEST_ROW)));
    return Array.from({ length: Math.ceil(floor.length / each) }, (_, i) => floor.slice(i * each, (i + 1) * each));
  });
  if (real && real.length <= MOST_ROWS) return real;
  const sorted = [...units].sort(byLabel);
  const across = Math.min(most, Math.max(2, Math.ceil(Math.sqrt(sorted.length * 1.7)), Math.ceil(sorted.length / 6)));
  return Array.from({ length: Math.ceil(sorted.length / across) }, (_, i) => sorted.slice(i * across, (i + 1) * across));
}

/** The same front, large and always whole. Each window opens its apartment. `look` paints them by something else than repairs. */
export function Front({ data, building, look }: { data: Data; building: Building; look?: (u: Unit) => { style: React.CSSProperties; className?: string; text: string; href: string } }) {
  const [shown, setShown] = useState('');
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = frontRows(units);
  const chosen = units.find((u) => u.id === shown);
  const columns = Math.max(2, ...rows.map((r) => r.length));
  const height = Math.max(30, Math.min(58, Math.floor(HIGHEST / Math.max(1, rows.length)) - 10));
  const window = (u: Unit) => {
    if (look) {
      const { style, className = '', text, href } = look(u);
      return <a key={u.id} href={`#${href}`} className={`window ${className}`} style={style} title={text} aria-label={text}>{u.label}</a>;
    }
    const light = unitLight(data, u.id);
    const marks = marksOf(data, u);
    const broken = data.repairs.filter((r) => r.unitId === u.id && r.status !== 'done').map((r) => titleShown(r.title));
    const about = [...broken, ...marks.map((m) => `${t(m.kind.name)}: ${m.reason}`)].join(', ');
    return <button key={u.id} type="button" onClick={() => setShown(u.id)} className={`window ${light} ${u.tenant ? '' : 'vacant-unit'} ${marked(marks)}`} style={paint(marks.map((m) => m.kind))} title={`${u.tenant || t('Vacant')}${about && `, ${about}`}`} aria-label={`${t('Apartment {unit}', { unit: u.label })}, ${u.tenant || t('vacant')}, ${light === 'off' ? t('nothing open') : t(light === 'urgent' ? 'urgent repair' : 'repair open')}${about && `, ${about}`}`}>{u.label}</button>;
  };
  return (
    <div className={`facade large paint-${building.color % 5}`} style={{ '--columns': columns, '--h': `${height}px`, '--min': `${widthFor(units)}px`, '--gap': `${rows.length > 5 || columns > 9 ? GAP : 14}px` } as React.CSSProperties}>
      <div className="roof"><i /><i /></div>
      <div className="wall">
        {rows.map((row, i) => <div className="floor" key={i}>{row.map(window)}</div>)}
        <div className="street"><i /></div>
      </div>
      {chosen && <UnitDialog key={chosen.id} data={data} unit={chosen} onClose={() => setShown('')} />}
    </div>
  );
}

/** Sky, clouds and the ground line that the buildings stand on. */
export function Sky() {
  return (
    <svg className="sky" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <circle cx="1010" cy="88" r="46" fill="#ffb067" />
      <g fill="#fff" transform="translate(330 0)">
        <path d="M150 112h170a26 26 0 0 0-8-51 44 44 0 0 0-82-14 34 34 0 0 0-54 24 21 21 0 0 0-26 41z" opacity=".95" />
        <path d="M480 118h124a19 19 0 0 0-6-37 32 32 0 0 0-60-10 25 25 0 0 0-39 17 15 15 0 0 0-19 30z" opacity=".8" />
      </g>
      <g fill="#bcd6ff" opacity=".7">
        <path d="M0 230h60v-44h70v70h50v-92h84v120h60v-60h90v40h70v-104h64v130h90v-74h76v50h62v-96h88v76h74v-42h90v86h80v-60h92v130H0z" />
      </g>
    </svg>
  );
}
