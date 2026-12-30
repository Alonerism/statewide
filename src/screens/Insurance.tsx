import type { Data } from '@/data/types';
import { money, plural, showDay, today } from '@/lib/dates';
import { covers, currentPolicies, EXPECTED_KINDS, levelOf, POLICY_KINDS } from '@/lib/insurance';
import { PolicyList } from '@/ui/PolicyRow';

export function Insurance({ data }: { data: Data }) {
  const current = currentPolicies(data);
  const due = current.filter((p) => levelOf(p) !== 'ok');
  const later = current.filter((p) => levelOf(p) === 'ok');
  const name = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? '';
  const insured = new Set(current.map((p) => p.buildingId)).size;
  const total = current.reduce((s, p) => s + (p.premium ?? 0), 0);
  const combined = POLICY_KINDS[2];
  const kinds = [...new Set([...EXPECTED_KINDS, ...current.map((p) => p.kind).filter((k) => k !== combined)])];
  return (
    <main className="column">
      <h1>Insurance</h1>
      <p className="facts">{current.length === 1 ? '1 policy' : `${current.length} policies`} across {plural(insured, 'building')}, {money(total)} a year.</p>
      <h2>Renew now</h2>
      {due.length ? <PolicyList data={data} policies={due} where={name} /> : <p className="empty">Nothing ends in the next 60 days.</p>}
      <h2>What each building has</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Building</th>{kinds.map((k) => <th key={k}>{k}</th>)}</tr></thead>
          <tbody>
            {data.buildings.map((b) => (
              <tr key={b.id}>
                <th scope="row"><a href={`#building-${b.id}-insurance`}>{b.name}</a></th>
                {kinds.map((k) => {
                  const p = current.filter((x) => x.buildingId === b.id && covers(x, k)).pop();
                  return <td key={k}>{!p ? EXPECTED_KINDS.includes(k) ? <span className="none">None</span> : <small>No</small> : p.endsOn < today() ? <b className="bad">Expired</b> : `Until ${showDay(p.endsOn)}`}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {later.length > 0 && <><h2>Up to date</h2><PolicyList data={data} policies={later} where={name} /></>}
    </main>
  );
}
