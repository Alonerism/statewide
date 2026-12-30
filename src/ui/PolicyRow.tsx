import type { Policy } from '@/data/types';
import { daysBetween, money, relative, showDay, today } from '@/lib/dates';
import { POLICY_WARNING_DAYS } from '@/lib/logic';

export function PolicyRow({ policy: p, where, onEdit, onRenew }: { policy: Policy; where?: string; onEdit: () => void; onRenew: () => void }) {
  const left = daysBetween(today(), p.endsOn);
  const level = left < 0 ? 'late' : left <= POLICY_WARNING_DAYS ? 'soon' : 'ok';
  return (
    <li>
      <div>
        <span className={`dot ${level}`} />
        <span className="grow">
          <b>{where ? `${where}, ${p.kind.toLowerCase()}` : p.kind}</b>
          <small>{[p.company, p.policyNumber, p.premium !== null && `${money(p.premium)} a year`].filter(Boolean).join(', ')}</small>
          {p.contact && <small>Agent: {p.contact}</small>}
        </span>
        <span className="when">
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
