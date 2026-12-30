import type { Building, Data } from '@/data/types';
import { floors, unitLight, type Light } from '@/lib/logic';

const words: Record<Light, string> = { off: 'nothing open', open: 'repair open', urgent: 'urgent repair' };

/**
 * The front of a building, one window per apartment, lit when a repair is open there.
 * With links, each window opens its apartment. Without, the drawing is decoration.
 */
export function Facade({ data, building, links = false }: { data: Data; building: Building; links?: boolean }) {
  const rows = floors(data.units.filter((u) => u.buildingId === building.id));
  const widest = Math.max(1, ...rows.map((r) => r.length));
  return (
    <div className={`facade paint-${building.color % 5} ${links ? 'large' : ''}`} aria-hidden={!links}>
      <div className="roof" />
      <div className="wall">
        {rows.map((row, i) => (
          <div className="floor" key={i} style={{ gridTemplateColumns: `repeat(${Math.min(widest, 10)}, minmax(0, 1fr))` }}>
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
