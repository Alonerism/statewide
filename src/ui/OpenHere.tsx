import type { Data } from '@/data/types';
import { showProblem, useManagerWords } from './managerWords';

/** Says what is already open in the same place, before someone sends it a second time. */
export function OpenHere({ data, buildingId, unitId }: { data: Data; buildingId: string; unitId: string | null }) {
  const w = useManagerWords();
  const open = data.repairs.filter((r) => r.status !== 'done' && r.buildingId === buildingId && r.unitId === unitId).sort((a, b) => b.reportedOn.localeCompare(a.reportedOn));
  if (!open.length) return null;
  return (
    <div className="note open-here">
      <b>{unitId ? w.openUnit : w.openWhole}</b>
      <ul>{open.slice(0, 3).map((r) => <li key={r.id}><a href={`#repair-${r.id}`}>{showProblem(w, r.title)}</a>, {w.sentOn(w.ago(r.reportedOn))}</li>)}{open.length > 3 && <li>{w.andMore(open.length - 3)}</li>}</ul>
    </div>
  );
}
