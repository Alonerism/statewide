import type { Policy } from '@/data/types';
import { daysBetween, money, relative, showDay, today } from '@/lib/dates';
import { KindIcon } from './kind';
import { POLICY_WARNING_DAYS } from '@/lib/logic';

export function PolicyRow({ policy: p, before, where, onEdit, onRenew }: { policy: Policy; before?: Policy; where?: string; onEdit: () => void; onRenew: () => void }) {
  const left = daysBetween(today(), p.endsOn);
  const level = left < 0 ? 'late' : left <= POLICY_WARNING_DAYS ? 'soon' : 'ok';
  const change = before?.premium && p.premium !== null ? Math.round((p.premium / before.premium - 1) * 100) : 0;
  const cover = [p.limit !== null && `Pays up to ${money(p.limit)}`, p.deductible !== null && `${money(p.deductible)} deductible`].filter(Boolean).join(', ');
  return (
    <li>
      <div>
        <KindIcon title={p.kind} kind="insurance" hot={level === 'late'} />
        <span className="grow">
          <b>{where ? `${where}, ${p.kind.toLowerCase()}` : p.kind}</b>
          <small>{[p.company, p.policyNumber, p.premium !== null && `${money(p.premium)} a year${change ? ` (${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last time)` : ''}`].filter(Boolean).join(', ')}</small>
          {cover && <small>{cover}</small>}
          {p.contact && <small>Agent: {p.contact}</small>}
        </span>
        <span className={`when ${level === 'ok' ? '' : 'near'}`}>
          <b>{showDay(p.endsOn)}</b>
          <small>{left < 0 ? 'ended' : 'ends'} {relative(p.endsOn)}</small>
        </span>
        <span className="acts">
          <button className={level === 'ok' ? '' : 'primary'} onClick={onRenew}>Renew</button>
          <button className="quiet" onClick={onEdit}>Edit</button>
        </span>
      </div>
    </li>
  );
}
