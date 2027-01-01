import { useState } from 'react';
import type { Building, Data, MarkKind, Unit } from '@/data/types';
import { t } from '@/lib/language';
import { WINDOW_GAP, frontRows, hasCrown, unitLight, windowWidth } from '@/lib/logic';
import { colorOf, kindsUsed, marksOf, paint } from '@/lib/marks';
import { titleShown } from '@/lib/problems';
import { UnitDialog } from './UnitDialog';
import './facade.css';

/** How high all the floors of a large front may get together, so the whole building is seen at once. */
const HIGHEST = 290;

/** What the colors on buildings and apartments mean. The one place that explains them. Only marks that these units have are named. */
export function Key({ data, units = data.units, children }: { data: Data; units?: Unit[]; children?: React.ReactNode }) {
  return <p className="legend">{children}<span><i className="occupied" /> {t('occupied')}</span> <span><i className="vacant-unit" /> {t('vacant')}</span> <span><i className="open" /> {t('open repair')}</span> <span><i className="urgent" /> {t('urgent')}</span> {kindsUsed(data, units).map((k) => <span key={k.id}><i style={{ background: colorOf(k).fill }} /> {t(k.name).toLowerCase()}</span>)}</p>;
}

/** Roof, floors and door. A much shorter top floor stands on the roof as a smaller block. */
function Walls({ rows, columns, window }: { rows: Unit[][]; columns: number; window: (u: Unit) => React.ReactNode }) {
  const crown = hasCrown(rows) ? rows[0] : null;
  const roof = <div className="roof"><i /><i /></div>;
  return (
    <>
      {crown && (
        <div className="crown" style={{ '--columns': crown.length, '--share': crown.length / columns } as React.CSSProperties}>
          {roof}
          <div className="wall"><div className="floor">{crown.map(window)}</div></div>
        </div>
      )}
      {crown ? <div className="roof ledge" /> : roof}
      <div className="wall">
        {(crown ? rows.slice(1) : rows).map((row, i) => <div className="floor" key={i}>{row.map(window)}</div>)}
        <div className="street"><i /></div>
      </div>
    </>
  );
}

const marked = (marks: { kind: MarkKind }[]) => (marks.length ? 'marked' : '');

/** The front of a building, one window per apartment, lit when a repair is open there. Small makes room for many buildings. */
export function Facade({ data, building, small = false }: { data: Data; building: Building; small?: boolean }) {
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = frontRows(units);
  const columns = Math.min(24, Math.max(2, ...rows.map((r) => r.length)));
  const width = small ? Math.max(2, Math.min(14, (98 - 3 * (columns - 1)) / columns)) : Math.max(6, Math.min(26, (165 - 9 * (columns - 1)) / columns));
  return (
    <div className={`facade paint-${building.color % 5} ${small ? 'small' : ''}`} style={{ '--columns': columns, '--w': `${width}px` } as React.CSSProperties} aria-hidden>
      <Walls rows={rows} columns={columns} window={(u) => { const marks = marksOf(data, u); return <span key={u.id} className={`window ${unitLight(data, u.id)} ${u.tenant ? '' : 'vacant-unit'} ${marked(marks)}`} style={paint(marks.map((m) => m.kind))} />; }} />
    </div>
  );
}

/** The same front, large and always whole. Each window opens its apartment. `look` paints them by something else than repairs. */
export function Front({ data, building, look }: { data: Data; building: Building; look?: (u: Unit) => { style: React.CSSProperties; className?: string; text: string; href: string } }) {
  const [shown, setShown] = useState('');
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = frontRows(units);
  const chosen = units.find((u) => u.id === shown);
  const columns = Math.max(2, ...rows.map((r) => r.length));
  const gap = rows.length > 4 || columns > 9 ? WINDOW_GAP : 14;
  const height = Math.max(30, Math.min(58, Math.floor(HIGHEST / Math.max(1, rows.length)) - gap));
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
    <div className={`facade large paint-${building.color % 5}`} style={{ '--columns': columns, '--h': `${height}px`, '--min': `${windowWidth(units)}px`, '--gap': `${gap}px` } as React.CSSProperties}>
      <Walls rows={rows} columns={columns} window={window} />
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
