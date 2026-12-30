import type { Building, Data } from '@/data/types';
import { floors, unitLight, type Light } from '@/lib/logic';

const words: Record<Light, string> = { off: 'nothing open', open: 'repair open', urgent: 'urgent repair' };

/**
 * The front of a building, one window per apartment, lit when a repair is open there.
 * With links, each window opens its apartment. Without, the drawing is decoration.
 */
export function Facade({ data, building, links = false }: { data: Data; building: Building; links?: boolean }) {
  const rows = floors(data.units.filter((u) => u.buildingId === building.id));
  const columns = Math.min(24, Math.max(2, ...rows.map((r) => r.length)));
  return (
    <div className={`facade paint-${building.color % 5} ${links ? 'large' : ''}`} style={{ '--columns': columns, ...(links ? {} : { '--w': `${Math.min(26, 260 / columns)}px` }) } as React.CSSProperties} aria-hidden={!links}>
      <div className="roof"><i /><i /></div>
      <div className="wall">
        {rows.map((row, i) => (
          <div className="floor" key={i}>
            {row.map((u) => {
              const light = unitLight(data, u.id);
              return links ? (
                <a key={u.id} href={`#unit-${u.id}`} className={`window ${light}`} title={u.tenant || 'Vacant'}
                  aria-label={`Apartment ${u.label}, ${u.tenant || 'vacant'}, ${words[light]}`}>
                  {u.label}
                </a>
              ) : (
                <span key={u.id} className={`window ${light}`} />
              );
            })}
          </div>
        ))}
        <div className="street"><i /></div>
      </div>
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
