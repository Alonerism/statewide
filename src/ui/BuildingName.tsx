import type { Building } from '@/data/types';

/** A building as the office knows it: its code, then its name. Stacked puts the code on a line above. Without a code only the name shows. */
export function BuildingName({ building, stacked = false }: { building: Pick<Building, 'code' | 'name'> | undefined; stacked?: boolean }) {
  if (!building) return null;
  const code = building.code.trim();
  return <span className={`b-name ${stacked ? 'stacked' : ''}`}>{code && <><span className="b-code">{code}</span>{' '}</>}{stacked ? <span>{building.name}</span> : building.name}</span>;
}
