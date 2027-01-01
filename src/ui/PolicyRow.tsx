import { useId, useState } from 'react';
import { Check, ChevronDown, Copy, Phone, X } from 'lucide-react';
import { savePolicy } from '@/data/store';
import type { Data, Policy } from '@/data/types';
import { daysBetween, money, relative, showDay, today, yearOf } from '@/lib/dates';
import { earlierPolicies, levelOf, previousPolicy, readAgent } from '@/lib/insurance';
import { callLink } from '@/lib/logic';
import { COVER_MEANING } from '@/lib/coverWords';
import { AskPolicy } from './AskPolicy';
import { Caveats } from './Caveats';
import { KindIcon } from './kind';
import { DocumentLink } from './Documents';
import { PolicyForm, type PolicyTask } from './PolicyForm';
import './insurance.css';
import './policy.css';
import { t } from '@/lib/language';

/** How far the policy is through its time, how long is left, and what to do about it. */
function Term({ policy: p, onTask }: { policy: Policy; onTask: (t: PolicyTask) => void }) {
  const level = p.closedOn ? 'ok' : levelOf(p);
  const now = today();
  const all = Math.max(1, daysBetween(p.startsOn, p.endsOn));
  const gone = Math.min(100, Math.max(0, (daysBetween(p.startsOn, now) / all) * 100));
  const left = daysBetween(now, p.endsOn);
  return (
    <div className={`term ${level}`}>
      <div className="term-top">
        <p><b>{p.closedOn ? t('No longer needed') : p.startsOn > now ? t('Starts {day}', { day: showDay(p.startsOn) }) : left < 0 ? t('Ended {when}', { when: relative(p.endsOn, now) }) : left === 0 ? t('Ends today') : t(left === 1 ? '{n} day left' : '{n} days left', { n: left })}</b></p>
        {!p.closedOn && <button type="button" className={level === 'ok' ? '' : 'primary'} onClick={() => onTask({ do: 'renew', policy: p })}>{t('Renew')}</button>}
      </div>
      <div className="term-bar" aria-hidden><i style={{ width: `${gone}%` }} /></div>
      <div className="term-ends"><span>{showDay(p.startsOn)}</span><span>{showDay(p.endsOn)}</span></div>
      {!p.closedOn && level !== 'ok' && (
        <label className="check">
          <input type="checkbox" checked={p.renewalStartedOn !== null} onChange={(e) => savePolicy({ ...p, renewalStartedOn: e.target.checked ? today() : null })} />
          {t('Renewal started, waiting for the agent')}
        </label>
      )}
    </div>
  );
}

function CopyNumber({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="quiet" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => undefined)}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? t('Copied') : t('Copy')}</button>;
}

/** Everything about one policy, the most asked things first and largest. */
export function PolicyDetails({ data, policy: p, onTask, onTyping = () => undefined }: { data: Data; policy: Policy; onTask: (t: PolicyTask) => void; onTyping?: (typing: boolean) => void }) {
  const [closing, setClosing] = useState(false);
  const earlier = earlierPolicies(data, p);
  const papers = earlier.some((e) => e.files.length > 0);
  const before = earlier[0];
  const units = data.units.filter((u) => u.buildingId === p.buildingId).length;
  const { name, reach } = readAgent(p.contact);
  const phone = reach.match(/\+?[\d(][\d\s().-]{5,}\d/)?.[0];
  const gap = before?.premium && p.premium !== null ? p.premium - before.premium : 0;
  const missing = [p.premium === null && t('Yearly cost'), p.limit === null && t('Pays up to'), p.deductible === null && t('Deductible'), !p.policyNumber && t('Policy number'), !p.contact && t('Agent'), !p.covers?.length && t('What it covers'), !p.files.length && t('Documents')].filter((x) => x !== false);
  const amount = (n: number | null) => (n === null ? <dd className="unknown">{t('Not filled in')}</dd> : <dd>{money(n)}</dd>);
  return (
    <div className="policy-details">
      <Term policy={p} onTask={onTask} />
      <dl className="policy-figures">
        <div><dt>{t('Yearly cost')}</dt>{amount(p.premium)}
          {gap !== 0 && <small className={gap > 0 ? 'bad' : ''}>{t(gap > 0 ? '{cost} more than the year before' : '{cost} less than the year before', { cost: money(Math.abs(gap)) })}</small>}
          {p.premium !== null && units > 0 && <small>{t('{cost} per apartment', { cost: money(Math.round(p.premium / units)) })}</small>}</div>
        <div><dt>{t('Pays up to')}</dt>{amount(p.limit)}{p.limit !== null && <small>{t('the most the insurance pays')}</small>}</div>
        <div><dt>{t('Deductible')}</dt>{amount(p.deductible)}{p.deductible !== null && <small>{t('what we pay first')}</small>}</div>
      </dl>
      <AskPolicy data={data} policy={p} />
      {p.covers && p.covers.length > 0 && (
        <section>
          <h3>{t('What it covers')}</h3>
          <ul className="policy-covers">
            {[...p.covers].sort((a, b) => Number(b.covered) - Number(a.covered)).map((c) => (
              <li key={c.name} className={c.covered ? '' : 'not'}>{c.covered ? <Check aria-hidden /> : <X aria-hidden />}<span>{t(c.name)}{COVER_MEANING[c.name] && <small>{t(COVER_MEANING[c.name])}</small>}{c.more && <small className="cover-own">{c.more}</small>}</span><b>{!c.covered ? t('Not covered') : c.amount === null ? t('Included') : money(c.amount)}</b></li>
            ))}
          </ul>
        </section>
      )}
      <div className="policy-people">
        <div className="policy-side">
        <section>
          <h3>{t('Who to call')}</h3>
          <p><b>{name || t('Not filled in')}</b>{reach && !phone && <><br />{reach}</>}</p>
          {phone && <a className="button" href={callLink(phone)}><Phone aria-hidden /> {reach.length < 32 ? reach : phone}</a>}
        </section>
        <section>
          <h3>{t('Policy')}</h3>
          <dl>
            <div><dt>{t('Company')}</dt><dd>{p.company}</dd></div>
            <div><dt>{t('Number')}</dt><dd>{p.policyNumber ? <>{p.policyNumber} <CopyNumber text={p.policyNumber} /></> : t('Not filled in')}</dd></div>
            {p.insured && <div><dt>{t('In the name of')}</dt><dd>{p.insured}</dd></div>}
            {p.lender && <div><dt>{t('Lender')}</dt><dd>{p.lender}</dd></div>}
          </dl>
        </section>
        </div>
        <Caveats list={p.caveats ?? []} onSave={(caveats) => savePolicy({ ...p, caveats })} onTyping={onTyping} />
      </div>
      {p.files.length > 0 && <section><h3>{t('Documents')}</h3><div className="docs">{p.files.map((f) => <DocumentLink key={f.id} file={f} />)}</div></section>}
      {p.notes && <section><h3>{t('Notes')}</h3><p>{p.notes}</p></section>}
      {!p.closedOn && missing.length > 0 && <p className="note policy-missing"><span>{t('Not filled in yet: {list}.', { list: missing.join(', ').toLowerCase() })}</span> <button type="button" onClick={() => onTask({ do: 'edit', policy: p })}>{t('Fill in')}</button></p>}
      {earlier.length > 0 && (
        <section>
          <h3>{t('Earlier years')}</h3>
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
        </section>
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
