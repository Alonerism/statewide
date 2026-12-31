import type { Data } from '@/data/types';
import { relative } from '@/lib/dates';

/** Says what is already open in the same place, before someone sends it a second time. */
export function OpenHere({ data, buildingId, unitId }: { data: Data; buildingId: string; unitId: string | null }) {
  const open = data.repairs.filter((r) => r.status !== 'done' && r.buildingId === buildingId && r.unitId === unitId).sort((a, b) => b.reportedOn.localeCompare(a.reportedOn));
  if (!open.length) return null;
  return (
    <div className="note open-here">
      <b>Already open {unitId ? 'in this apartment' : 'for the whole building'}</b>
      <ul>{open.slice(0, 3).map((r) => <li key={r.id}><a href={`#repair-${r.id}`}>{r.title}</a>, sent {relative(r.reportedOn)}</li>)}{open.length > 3 && <li>and {open.length - 3} more</li>}</ul>
    </div>
  );
}
