import { useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { Building, Data, Day, Policy } from '@/data/types';
import { money, plural, relative, showDay, today } from '@/lib/dates';
import { agentGroups, covers, currentPolicies, endMonths, EXPECTED_KINDS, kindColumns, levelOf } from '@/lib/insurance';
import { Dialog } from './bits';
import { PolicyDetails } from './PolicyRow';
import type { PolicyTask } from './PolicyForm';
import './insurance.css';

type View = { data: Data; onOpen: (p: Policy) => void };

const ends = (p: Policy) => {
  const level = levelOf(p);
  return level === 'late' ? `Ended ${showDay(p.endsOn, false)}` : level === 'soon' ? `Ends ${showDay(p.endsOn, false)}` : `Until ${showDay(p.endsOn)}`;
};

function Tile({ policy: p, title, building, onOpen }: { policy: Policy; title: string; building: string; onOpen: (p: Policy) => void }) {
  return (
    <button className={`tile ${levelOf(p)}`} aria-label={`${building}, ${p.kind.toLowerCase()}, ${p.company}, ${ends(p)}`} onClick={() => onOpen(p)}>
      <b>{ends(p)}</b>
      <span>{title}</span>
    </button>
  );
}

/** Buildings down the side, kinds of insurance across. An empty box is the way to add that policy. */
export function BuildingGrid({ data, onOpen, onAdd }: View & { onAdd: (b: Building, kind: string) => void }) {
  const kinds = kindColumns(data);
  const current = currentPolicies(data);
  return (
    <div className="board-scroll">
      <div className="board" style={{ '--kinds': kinds.length } as CSSProperties}>
        <div className="board-row head" aria-hidden><span />{kinds.map((k) => <span key={k}>{k}</span>)}</div>
        {data.buildings.map((b) => (
          <section key={b.id} className="board-row" aria-label={b.name}>
            <a href={`#building-${b.id}-insurance`}><b>{b.name}</b><small>{b.address}</small></a>
            {kinds.map((k) => {
              const found = current.filter((p) => p.buildingId === b.id && covers(p, k));
              const needed = EXPECTED_KINDS.includes(k);
              return (
                <div key={k} className={found.length || needed ? 'cell' : 'cell spare'}>
                  <small className="kind-name">{k}</small>
                  {found.map((p) => <Tile key={p.id} policy={p} title={p.company} building={b.name} onOpen={onOpen} />)}
                  {!found.length && (
                    <button className={`tile ${needed ? 'missing' : 'blank'}`} aria-label={`Add ${k.toLowerCase()} insurance for ${b.name}`} onClick={() => onAdd(b, k)}>
                      {needed ? <><b>Missing</b><span><Plus /> Add</span></> : <Plus />}
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

export function AgentBoard({ data, onOpen }: View) {
  return (
    <div className="agents">
      {agentGroups(data).map((g) => (
        <section key={g.name} className="agent">
          <header>
            <h2>{g.name || 'No agent written down'}</h2>
            <p>{g.reach && <>{g.reach}<br /></>}{plural(g.buildings.length, 'building')}, {money(g.policies.reduce((s, p) => s + (p.premium ?? 0), 0))} a year</p>
          </header>
          <div>
            {g.buildings.map(({ building: b, policies }) => (
              <div key={b.id} className="agent-building">
                <a href={`#building-${b.id}-insurance`}><b>{b.name}</b></a>
                {policies.map((p) => <Tile key={p.id} policy={p} title={p.kind} building={b.name} onOpen={onOpen} />)}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const monthName = (first: Day, year = false) =>
  new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', ...(year ? { year: 'numeric' } : {}) });

export function EndCalendar({ data, onOpen }: View) {
  const [skip, setSkip] = useState(0);
  const now = today();
  const months = endMonths(data, now, skip);
  const name = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? '';
  /** Policies that ended before this month would otherwise be on no page at all. */
  const old = skip === 0 ? currentPolicies(data).filter((p) => p.endsOn.slice(0, 7) < now.slice(0, 7)) : [];
  const entry = (p: Policy, month: boolean) => (
    <button key={p.id} className={`due-date ${levelOf(p)}`} aria-label={`${name(p.buildingId)}, ${p.kind.toLowerCase()}, ${ends(p)}`} onClick={() => onOpen(p)}>
      <b>{month ? Number(p.endsOn.slice(8)) : showDay(p.endsOn)}</b>
      <span>{name(p.buildingId)}<small>{p.kind}</small></span>
    </button>
  );
  return (
    <>
      <div className="calendar-head">
        <button className="icon" aria-label="Earlier 12 months" disabled={skip === 0} onClick={() => setSkip(skip - 12)}><ChevronLeft /></button>
        <h2 aria-live="polite">{monthName(months[0].first, true)} to {monthName(months[11].first, true)}</h2>
        <button className="icon" aria-label="Next 12 months" onClick={() => setSkip(skip + 12)}><ChevronRight /></button>
      </div>
      {old.length > 0 && <section className="overdue"><h3>Ended earlier, not renewed</h3><div>{old.map((p) => entry(p, false))}</div></section>}
      {months.every((m) => !m.policies.length) && <p className="empty">No policy on file ends in these months.</p>}
      <div className="calendar">
        {months.map(({ first, policies }) => (
          <section key={first} className={`${policies.length ? '' : 'quiet-month'} ${first.slice(0, 7) === now.slice(0, 7) ? 'this-month' : ''}`}>
            <h3>{monthName(first)}{(first.slice(5, 7) === '01' || first === months[0].first) && <small> {first.slice(0, 4)}</small>}</h3>
            {policies.map((p) => entry(p, true))}
          </section>
        ))}
      </div>
    </>
  );
}

/** One policy, opened from any of the views. */
export function PolicyDialog({ data, policy: p, onTask, onClose }: { data: Data; policy: Policy; onTask: (t: PolicyTask) => void; onClose: () => void }) {
  const b = data.buildings.find((x) => x.id === p.buildingId);
  const level = levelOf(p);
  return (
    <Dialog title={`${b?.name}, ${p.kind.toLowerCase()}`} onClose={onClose}>
      <div className="policy-top">
        <p>
          <b className={level === 'ok' ? '' : 'bad'}>{level === 'late' ? 'Ended' : 'Ends'} {relative(p.endsOn)}, on {showDay(p.endsOn)}</b><br />
          {p.company}{p.premium !== null && `, ${money(p.premium)} a year`}
        </p>
        {!p.closedOn && <button className={level === 'ok' ? '' : 'primary'} onClick={() => onTask({ do: 'renew', policy: p })}>Renew</button>}
      </div>
      <PolicyDetails data={data} policy={p} onTask={onTask} />
    </Dialog>
  );
}
