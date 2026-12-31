import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Building, Data } from '@/data/types';
import { closedPolicies, currentPolicies, missingKinds } from '@/lib/insurance';
import { PolicyForm } from './PolicyForm';
import { PolicyList } from './PolicyRow';

/** Everything about one building's insurance: what it has, what is missing, and the years before. */
export function BuildingInsurance({ data, building: b }: { data: Data; building: Building }) {
  const [adding, setAdding] = useState<string | null>(null);
  const policies = currentPolicies(data, b.id);
  const closed = closedPolicies(data, b.id);
  const missing = missingKinds(data, b.id);
  return (
    <>
      <div className="title">
        <h2>Insurance</h2>
        <button onClick={() => setAdding('any')}><Plus /> Add policy</button>
      </div>
      {policies.length ? (
        <>
          {missing.map((kind) => (
            <div className="gap" key={kind}><span>No {kind.toLowerCase()} policy on file.</span><button onClick={() => setAdding(kind)}><Plus /> Add it</button></div>
          ))}
          <PolicyList data={data} policies={policies} />
        </>
      ) : <p className="empty">No policy on file. Add one and StateWide will warn you 60 days before it ends.</p>}
      {closed.length > 0 && (
        <details className="closed-policies">
          <summary>No longer needed ({closed.length})</summary>
          <PolicyList data={data} policies={closed} />
        </details>
      )}
      {adding && <PolicyForm data={data} buildingId={b.id} task={{ do: 'add', kind: adding === 'any' ? undefined : adding }} onClose={() => setAdding(null)} />}
    </>
  );
}
