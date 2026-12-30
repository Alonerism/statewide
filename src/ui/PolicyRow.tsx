import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { savePolicy } from '@/data/store';
import type { Data, Policy } from '@/data/types';
import { money, relative, showDay, today, yearOf } from '@/lib/dates';
import { earlierPolicies, levelOf, previousPolicy } from '@/lib/insurance';
import { KindIcon } from './kind';
import { DocumentLink } from './Documents';
import { PolicyForm, type PolicyTask } from './PolicyForm';
import './insurance.css';

const amount = (n: number | null) => (n === null ? 'Not filled in' : money(n));

export function PolicyDetails({ data, policy: p, onTask }: { data: Data; policy: Policy; onTask: (t: PolicyTask) => void }) {
  const [closing, setClosing] = useState(false);
  const earlier = earlierPolicies(data, p);
  const papers = earlier.some((e) => e.files.length > 0);
  return (
    <div className="policy-details">
      <dl>
        <div><dt>Pays up to</dt><dd>{amount(p.limit)}</dd></div>
        <div><dt>Deductible</dt><dd>{amount(p.deductible)}</dd></div>
        <div><dt>Agent</dt><dd>{p.contact || 'Not filled in'}</dd></div>
        <div><dt>Policy number</dt><dd>{p.policyNumber || 'Not filled in'}</dd></div>
      </dl>
      {p.notes && <p>{p.notes}</p>}
      {p.files.length > 0 && <div className="docs">{p.files.map((f) => <DocumentLink key={f.id} file={f} />)}</div>}
      {earlier.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Earlier</th><th>Company</th><th>Yearly cost</th><th>Pays up to</th>{papers && <th>Documents</th>}<th /></tr></thead>
            <tbody>
              {earlier.map((e) => (
                <tr key={e.id}>
                  <th scope="row">{yearOf(e.startsOn)} to {yearOf(e.endsOn)}</th>
                  <td>{e.company}</td>
                  <td>{e.premium === null ? '' : money(e.premium)}</td>
                  <td>{e.limit === null ? '' : money(e.limit)}</td>
                  {papers && <td>{e.files.map((f) => <DocumentLink key={f.id} file={f} />)}</td>}
                  <td><button className="quiet" aria-label={`Edit ${yearOf(e.startsOn)} policy`} onClick={() => onTask({ do: 'edit', policy: e })}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!p.closedOn && levelOf(p) !== 'ok' && (
        <label className="check">
          <input type="checkbox" checked={p.renewalStartedOn !== null} onChange={(e) => savePolicy({ ...p, renewalStartedOn: e.target.checked ? today() : null })} />
          Renewal started, waiting for the agent
        </label>
      )}
      <div className="policy-acts">
        <button onClick={() => onTask({ do: 'edit', policy: p })}>Edit</button>
        <button onClick={() => onTask({ do: 'earlier', policy: earlier[earlier.length - 1] ?? p })}>Add an earlier year</button>
        {p.closedOn
          ? <button onClick={() => savePolicy({ ...p, closedOn: null })}>Bring back</button>
          : closing
            ? <span className="sure">Stop renewal warnings for this policy?
                <button onClick={() => savePolicy({ ...p, closedOn: today() })}>Stop them</button>
                <button className="quiet" onClick={() => setClosing(false)}>Keep</button>
              </span>
            : <button className="quiet" onClick={() => setClosing(true)}>No longer needed</button>}
      </div>
    </div>
  );
}

function PolicyRow({ data, policy: p, where, onTask }: { data: Data; policy: Policy; where?: string; onTask: (t: PolicyTask) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const now = today();
  const level = p.closedOn ? 'ok' : levelOf(p);
  const before = previousPolicy(data, p);
  const change = before?.premium && p.premium !== null ? Math.round((p.premium / before.premium - 1) * 100) : 0;
  const facts = [p.company, p.premium !== null && `${money(p.premium)} a year${change ? `, ${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than the year before` : ''}`];
  return (
    <li>
      <div className="policy">
        <KindIcon title={p.kind} kind="insurance" hot={level === 'late'} />
        <span className="grow">
          <b>{where ? `${where}, ${p.kind.toLowerCase()}` : p.kind}</b>
          <small>{facts.filter(Boolean).join(', ')}</small>
          {!p.closedOn && level !== 'ok' && p.renewalStartedOn && <small>Renewal started {showDay(p.renewalStartedOn, false)}</small>}
          {p.startsOn > now && <small>Starts {showDay(p.startsOn)}{before && before.endsOn >= now ? '. The earlier policy covers until then' : ''}</small>}
        </span>
        <span className={`when ${level === 'ok' ? '' : 'near'}`}>
          <b>{showDay(p.endsOn)}</b>
          <small>{p.endsOn < now ? 'ended' : 'ends'} {relative(p.endsOn)}</small>
        </span>
        <span className="acts">
          {!p.closedOn && level !== 'ok' && <button className="primary" onClick={() => onTask({ do: 'renew', policy: p })}>Renew</button>}
          </span>
        <button className="icon more" aria-label={`Details of ${where ? `${where}, ` : ''}${p.kind.toLowerCase()}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><ChevronDown /></button>
      </div>
      <div id={id} hidden={!open} className="policy-panel">{open && <PolicyDetails data={data} policy={p} onTask={onTask} />}</div>
    </li>
  );
}

export function PolicyList({ data, policies, where }: { data: Data; policies: Policy[]; where?: (buildingId: string) => string }) {
  const [task, setTask] = useState<Exclude<PolicyTask, { do: 'add' }> | null>(null);
  return (
    <>
      <ul className="rows">
        {policies.map((p) => <PolicyRow key={p.id} data={data} policy={p} where={where?.(p.buildingId)} onTask={(t) => t.do !== 'add' && setTask(t)} />)}
      </ul>
      {task && <PolicyForm data={data} buildingId={task.policy.buildingId} task={task} onClose={() => setTask(null)} />}
    </>
  );
}
