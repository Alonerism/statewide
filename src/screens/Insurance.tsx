import { useState } from 'react';
import type { Data, Policy } from '@/data/types';
import { money, plural, showDay, today } from '@/lib/dates';
import { previousPolicy } from '@/lib/logic';
import { PolicyForm } from '@/ui/forms';
import { PolicyRow } from '@/ui/PolicyRow';

export function Insurance({ data }: { data: Data }) {
  const [open, setOpen] = useState<{ policy?: Policy; renew?: Policy } | null>(null);
  const current = data.policies.filter((p) => !p.renewedById).sort((a, b) => a.endsOn.localeCompare(b.endsOn));
  const name = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? '';
  const missing = data.buildings.filter((b) => !data.policies.some((p) => p.buildingId === b.id));
  const total = current.reduce((s, p) => s + (p.premium ?? 0), 0);
  const kinds = [...new Set(['Property', 'Liability', ...current.map((p) => p.kind)])];
  const subject = open?.policy ?? open?.renew;
  return (
    <main className="narrow">
      <h1>Insurance</h1>
      <p className="facts">{current.length === 1 ? '1 policy' : `${current.length} policies`} across {plural(data.buildings.length - missing.length, 'building')}, {money(total)} a year. The next to end comes first.</p>
      {missing.length > 0 && (
        <p className="note">No policy on file for {missing.map((b, i) => <span key={b.id}>{i > 0 && ', '}<a href={`#building-${b.id}-insurance`}>{b.name}</a></span>)}.</p>
      )}
      <ul className="rows">
        {current.map((p) => <PolicyRow key={p.id} policy={p} before={previousPolicy(data, p)} where={name(p.buildingId)} onRenew={() => setOpen({ renew: p })} onEdit={() => setOpen({ policy: p })} />)}
      </ul>
      <h2>What each building has</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Building</th>{kinds.map((k) => <th key={k}>{k}</th>)}</tr></thead>
          <tbody>
            {data.buildings.map((b) => (
              <tr key={b.id}>
                <th scope="row"><a href={`#building-${b.id}-insurance`}>{b.name}</a></th>
                {kinds.map((k) => {
                  const p = current.find((x) => x.buildingId === b.id && x.kind === k);
                  return <td key={k}>{!p ? <span className="none">None</span> : p.endsOn < today() ? <b className="bad">Expired</b> : `Until ${showDay(p.endsOn)}`}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && subject && <PolicyForm buildingId={subject.buildingId} policy={open.policy} renew={open.renew} onClose={() => setOpen(null)} />}
    </main>
  );
}
