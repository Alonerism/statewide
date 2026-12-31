import { useState } from 'react';
import type { Building, Data, Unit } from '@/data/types';
import { byLabel, evenRows, floors, unitLight, type Light } from '@/lib/logic';

/** With more windows than this, the front starts cut off, so the building's record stays within reach. */
const LONG = 42;

/** What the colors on buildings and apartments mean. The one place that explains them. */
export function Key({ children }: { children?: React.ReactNode }) {
  return <p className="legend">{children}<span><i className="occupied" /> occupied</span> <span><i className="vacant-unit" /> vacant</span> <span><i className="open" /> open repair</span> <span><i className="urgent" /> urgent</span></p>;
}

const words: Record<Light, string> = { off: 'nothing open', open: 'repair open', urgent: 'urgent repair' };

/** The front of a building, one window per apartment, lit when a repair is open there. Small makes room for many buildings. */
export function Facade({ data, building, small = false }: { data: Data; building: Building; small?: boolean }) {
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = floors(units) ?? evenRows(units);
  const columns = Math.min(24, Math.max(2, ...rows.map((r) => r.length)));
  const width = small ? Math.max(2, Math.min(12, (84 - 3 * (columns - 1)) / columns)) : Math.max(6, Math.min(26, (165 - 9 * (columns - 1)) / columns));
  return (
    <div className={`facade paint-${building.color % 5} ${small ? 'small' : ''}`} style={{ '--columns': columns, '--w': `${width}px` } as React.CSSProperties} aria-hidden>
      <div className="roof"><i /><i /></div>
      <div className="wall">
        {rows.map((row, i) => <div className="floor" key={i}>{row.map((u) => <span key={u.id} className={`window ${unitLight(data, u.id)} ${u.tenant ? '' : 'vacant-unit'}`} />)}</div>)}
        <div className="street"><i /></div>
      </div>
    </div>
  );
}

/** The same front, large, where each window opens its apartment. */
export function Front({ data, building }: { data: Data; building: Building }) {
  const [whole, setWhole] = useState(false);
  const units = data.units.filter((u) => u.buildingId === building.id);
  const rows = floors(units);
  const longest = Math.max(2, ...units.map((u) => u.label.length));
  const columns = rows ? Math.max(2, ...rows.map((r) => r.length)) : Math.min(units.length, 12);
  const window = (u: Unit) => {
    const light = unitLight(data, u.id);
    return <a key={u.id} href={`#unit-${u.id}`} className={`window ${light} ${u.tenant ? '' : 'vacant-unit'}`} title={`${u.tenant || 'Vacant'}${light === 'off' ? '' : `, ${words[light]}`}`} aria-label={`Apartment ${u.label}, ${u.tenant || 'vacant'}, ${words[light]}`}>{u.label}</a>;
  };
  return (
    <div className={`facade large paint-${building.color % 5} ${rows ? '' : 'flow'} ${units.length > 30 ? 'many' : ''} ${units.length > LONG && !whole ? 'long' : ''}`} style={{ '--columns': columns, '--min': `${Math.max(46, longest * 9 + 16)}px` } as React.CSSProperties}>
      <div className="roof"><i /><i /></div>
      <div className="wall">
        {rows ? rows.map((row, i) => <div className="floor" key={i}>{row.map(window)}</div>) : <div className="floor">{[...units].sort(byLabel).map(window)}</div>}
        <div className="street"><i /></div>
      </div>
      {units.length > LONG && !whole && <button className="all" onClick={() => setWhole(true)}>Show all {units.length} apartments</button>}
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
