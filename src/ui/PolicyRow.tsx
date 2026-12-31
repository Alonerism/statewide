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
import { t } from '@/lib/language';

const amount = (n: number | null) => (n === null ? t('Not filled in') : money(n));

export function PolicyDetails({ data, policy: p, onTask }: { data: Data; policy: Policy; onTask: (t: PolicyTask) => void }) {
  const [closing, setClosing] = useState(false);
  const earlier = earlierPolicies(data, p);
  const papers = earlier.some((e) => e.files.length > 0);
  return (
    <div className="policy-details">
      <dl>
        <div><dt>{t('Pays up to')}</dt><dd>{amount(p.limit)}</dd></div>
        <div><dt>{t('Deductible')}</dt><dd>{amount(p.deductible)}</dd></div>
        <div><dt>{t('Agent')}</dt><dd>{p.contact || t('Not filled in')}</dd></div>
        <div><dt>{t('Policy number')}</dt><dd>{p.policyNumber || t('Not filled in')}</dd></div>
      </dl>
      {p.notes && <p>{p.notes}</p>}
      {p.files.length > 0 && <div className="docs">{p.files.map((f) => <DocumentLink key={f.id} file={f} />)}</div>}
      {earlier.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>{t('Earlier')}</th><th>{t('Company')}</th><th>{t('Yearly cost')}</th><th>{t('Pays up to')}</th>{papers && <th>{t('Documents')}</th>}<th /></tr></thead>
            <tbody>
              {earlier.map((e) => (
                <tr key={e.id}>
                  <th scope="row">{t('{from} to {to}', { from: yearOf(e.startsOn), to: yearOf(e.endsOn) })}</th>
                  <td>{e.company}</td>
                  <td>{e.premium === null ? '' : money(e.premium)}</td>
                  <td>{e.limit === null ? '' : money(e.limit)}</td>
                  {papers && <td>{e.files.map((f) => <DocumentLink key={f.id} file={f} />)}</td>}
                  <td><button className="quiet" aria-label={t('Edit {year} policy', { year: yearOf(e.startsOn) })} onClick={() => onTask({ do: 'edit', policy: e })}>{t('Edit')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!p.closedOn && levelOf(p) !== 'ok' && (
        <label className="check">
          <input type="checkbox" checked={p.renewalStartedOn !== null} onChange={(e) => savePolicy({ ...p, renewalStartedOn: e.target.checked ? today() : null })} />
          {t('Renewal started, waiting for the agent')}
        </label>
      )}
      <div className="policy-acts">
        <button onClick={() => onTask({ do: 'edit', policy: p })}>{t('Edit')}</button>
        <button onClick={() => onTask({ do: 'earlier', policy: earlier[earlier.length - 1] ?? p })}>{t('Add an earlier year')}</button>
        {p.closedOn
          ? <button onClick={() => savePolicy({ ...p, closedOn: null })}>{t('Bring back')}</button>
          : closing
            ? <span className="sure">{t('Stop renewal warnings for this policy?')}
                <button onClick={() => savePolicy({ ...p, closedOn: today() })}>{t('Stop them')}</button>
                <button className="quiet" onClick={() => setClosing(false)}>{t('Keep#warnings')}</button>
              </span>
            : <button className="quiet" onClick={() => setClosing(true)}>{t('No longer needed')}</button>}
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
  const facts = [p.company, p.premium !== null && t('{cost} a year', { cost: money(p.premium) }), change !== 0 && t(change > 0 ? '{n}% more than the year before' : '{n}% less than the year before', { n: Math.abs(change) })];
  return (
    <li>
      <div className="policy">
        <KindIcon title={p.kind} kind="insurance" hot={level === 'late'} />
        <span className="grow">
          <b>{where ? `${where}, ${t(p.kind).toLowerCase()}` : t(p.kind)}</b>
          <small>{facts.filter(Boolean).join(', ')}</small>
          {!p.closedOn && level !== 'ok' && p.renewalStartedOn && <small>{t('Renewal started {day}', { day: showDay(p.renewalStartedOn, false) })}</small>}
          {p.startsOn > now && <small>{t('Starts {day}', { day: showDay(p.startsOn) })}{before && before.endsOn >= now ? `. ${t('The earlier policy covers until then')}` : ''}</small>}
        </span>
        <span className={`when ${level === 'ok' ? '' : 'near'}`}>
          <b>{showDay(p.endsOn)}</b>
          <small>{p.endsOn < now ? t('ended') : t('ends')} {relative(p.endsOn)}</small>
        </span>
        <span className="acts">
          {!p.closedOn && level !== 'ok' && <button className="primary" onClick={() => onTask({ do: 'renew', policy: p })}>{t('Renew')}</button>}
          </span>
        <button className="icon more" aria-label={t('Details of {name}', { name: [where, t(p.kind).toLowerCase()].filter(Boolean).join(', ') })} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><ChevronDown /></button>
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
