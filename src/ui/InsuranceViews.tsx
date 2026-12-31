import type { CSSProperties } from 'react';
import { addressLine, byName } from '@/lib/logic';
import { Plus } from 'lucide-react';
import type { Building, Data, Policy } from '@/data/types';
import { money, plural, relative, showDay } from '@/lib/dates';
import { agentGroups, covers, currentPolicies, EXPECTED_KINDS, kindColumns, levelOf, missingKinds } from '@/lib/insurance';
import { Dialog } from './bits';
import { PolicyDetails } from './PolicyRow';
import type { PolicyTask } from './PolicyForm';
import { YearCalendar } from './YearCalendar';
import './insurance.css';
import { t } from '@/lib/language';

type View = { data: Data; onOpen: (p: Policy) => void };

const ends = (p: Policy) => {
  const level = levelOf(p);
  return level === 'late' ? t('Ended {day}', { day: showDay(p.endsOn, false) }) : level === 'soon' ? t('Ends {day}', { day: showDay(p.endsOn, false) }) : t('Until {day}', { day: showDay(p.endsOn) });
};

function Tile({ policy: p, title, building, onOpen }: { policy: Policy; title: string; building: string; onOpen: (p: Policy) => void }) {
  return (
    <button className={`tile ${levelOf(p)}`} aria-label={`${building}, ${t(p.kind).toLowerCase()}, ${p.company}, ${ends(p)}`} onClick={() => onOpen(p)}>
      <b>{ends(p)}</b>
      <span>{title}</span>
    </button>
  );
}

/** Buildings down the side, kinds of insurance across. An empty box is the way to add that policy. */
export function BuildingGrid({ data, onOpen, onAdd, onlyNeeds }: View & { onlyNeeds: boolean; onAdd: (b: Building, kind: string) => void }) {
  const kinds = kindColumns(data);
  const current = currentPolicies(data);
  const buildings = [...data.buildings].sort(byName)
    .filter((b) => !onlyNeeds || missingKinds(data, b.id).length > 0 || current.some((p) => p.buildingId === b.id && levelOf(p) !== 'ok'));
  return (
    <div className={kinds.length > 3 ? 'board-scroll' : 'board-scroll fits'}>
      <div className="board" style={{ '--kinds': kinds.length } as CSSProperties}>
        <div className="board-row head" aria-hidden><span />{kinds.map((k) => <span key={k}>{t(k)}</span>)}</div>
        {buildings.map((b) => (
          <section key={b.id} className="board-row" aria-label={b.name}>
            <a href={`#building-${b.id}-insurance`}><b>{b.name}</b><small>{addressLine(b)}</small></a>
            {kinds.map((k) => {
              const found = current.filter((p) => p.buildingId === b.id && covers(p, k));
              const needed = EXPECTED_KINDS.includes(k);
              return (
                <div key={k} className={found.length || needed ? 'cell' : 'cell spare'}>
                  <small className="kind-name">{t(k)}</small>
                  {found.map((p) => <Tile key={p.id} policy={p} title={p.company} building={b.name} onOpen={onOpen} />)}
                  {!found.length && (
                    <button className={`tile ${needed ? 'missing' : 'blank'}`} aria-label={t('Add {kind} insurance for {building}', { kind: t(k).toLowerCase(), building: b.name })} onClick={() => onAdd(b, k)}>
                      {needed ? <><b>{t('Missing')}</b><span><Plus /> {t('Add')}</span></> : <Plus />}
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
            <h2>{g.name || t('No agent written down')}</h2>
            <p>{g.reach && <>{g.reach}<br /></>}{plural(g.buildings.length, 'building')}, {t('{cost} a year', { cost: money(g.policies.reduce((s, p) => s + (p.premium ?? 0), 0)) })}</p>
          </header>
          <div>
            {g.buildings.map(({ building: b, policies }) => (
              <div key={b.id} className="agent-building">
                <a href={`#building-${b.id}-insurance`}><b>{b.name}</b></a>
                {policies.map((p) => <Tile key={p.id} policy={p} title={t(p.kind)} building={b.name} onOpen={onOpen} />)}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function EndCalendar({ data, onOpen }: View) {
  const items = currentPolicies(data).map((p) => ({
    id: p.id, on: p.endsOn, level: levelOf(p), detail: t(p.kind), onOpen: () => onOpen(p),
    title: data.buildings.find((b) => b.id === p.buildingId)?.name ?? '',
  }));
  return <YearCalendar items={items} before={t('Ended earlier, not renewed')} empty={t('No policy on file ends in these months.')} />;
}

/** One policy, opened from any of the views. */
export function PolicyDialog({ data, policy: p, onTask, onClose }: { data: Data; policy: Policy; onTask: (t: PolicyTask) => void; onClose: () => void }) {
  const b = data.buildings.find((x) => x.id === p.buildingId);
  const level = levelOf(p);
  return (
    <Dialog title={`${b?.name}, ${t(p.kind).toLowerCase()}`} onClose={onClose}>
      <div className="policy-top">
        <p>
          <b className={level === 'ok' ? '' : 'bad'}>{t(level === 'late' ? 'Ended {when}, on {day}' : 'Ends {when}, on {day}', { when: relative(p.endsOn), day: showDay(p.endsOn) })}</b><br />
          {p.company}{p.premium !== null && `, ${t('{cost} a year', { cost: money(p.premium) })}`}
        </p>
        {!p.closedOn && <button className={level === 'ok' ? '' : 'primary'} onClick={() => onTask({ do: 'renew', policy: p })}>{t('Renew')}</button>}
      </div>
      <PolicyDetails data={data} policy={p} onTask={onTask} />
    </Dialog>
  );
}
