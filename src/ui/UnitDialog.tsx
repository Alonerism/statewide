import { useState } from 'react';
import { ArrowRight, ChevronRight, Phone } from 'lucide-react';
import type { Data, Repair, Unit } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today } from '@/lib/dates';
import { t } from '@/lib/language';
import { callLink, costOf, leaseEnding, leaseShown, vacantSince } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { Dialog, Status } from './bits';
import { KindIcon } from './kind';
import { Marks } from './Marks';
import { Photos } from './Photos';
import { StoryDialog } from './Story';
import './unit.css';

const LATEST = 4;

/** What is broken there now: the request, how far it is, and its photos. */
export function OpenRepairs({ data, repairs, onStory }: { data: Data; repairs: Repair[]; onStory: (r: Repair) => void }) {
  return (
    <>
      {repairs.map((r) => {
        const manager = data.managers.find((m) => m.name === r.reportedBy);
        return (
          <article className={`open-now ${r.urgent ? 'is-urgent' : ''}`} key={r.id}>
            <header><KindIcon title={r.title} type={r.type} hot={r.urgent} /><h3>{titleShown(r.title)}<small>{t('Sent {when} by {name}', { when: relative(r.reportedOn), name: t(r.reportedBy) })}{manager?.phone && <>, <a href={callLink(manager.phone)}>{manager.phone}</a></>}</small></h3><Status repair={r} /></header>
            {r.details && <p>{r.details}</p>}
            <p className="facts">{r.status === 'new' ? t('The office has not passed it on yet.') : r.status === 'review' ? t('{name} is finished. It waits for the weekly check.', { name: r.worker || t('The worker') }) : r.worker ? r.scheduledOn ? t('{name} has it, visit {day}.', { name: r.worker, day: showDay(r.scheduledOn, false) }) : t('{name} has it, no visit day yet.', { name: r.worker }) : t('Passed on, no worker yet.')}</p>
            {r.workDone && <p>{r.workDone}</p>}
            <Photos photos={r.photos} />
            <div className="acts"><a className="button primary" href={`#repair-${r.id}`}>{t('Open the work order')} <ArrowRight /></a><button className="quiet" onClick={() => onStory(r)}>{t('What happened so far')}</button></div>
          </article>
        );
      })}
    </>
  );
}

/** Who lives there, or since when nobody does. */
export function UnitFacts({ unit: u, spent }: { unit: Unit; spent: string }) {
  const since = vacantSince(u);
  return (
    <dl className="unit-facts">
      <div className="unit-who"><dt>{u.tenant ? t('Tenant') : since ? t('Vacant since') : t('Vacant')}</dt>
        <dd>{u.tenant || (since ? <>{showDay(since)}<small>{plural(daysBetween(since, today()), 'day')}</small></> : <>{t('Nobody lives here')}<small>{t('Since when is not on file.')}</small></>)}{u.phone && <a href={callLink(u.phone)}><Phone /> {u.phone}</a>}</dd></div>
      <div><dt>{t('Rent')}</dt><dd>{u.rent === null ? t('Not set') : t('{money} a month', { money: money(u.rent) })}</dd></div>
      {u.tenant && <div><dt>{t('Lease ends')}</dt><dd>{leaseShown(u)}{u.leaseEndsOn && leaseEnding(u) && <small className="bad">{relative(u.leaseEndsOn)}</small>}</dd></div>}
      <div><dt>{t('Repairs so far')}</dt><dd>{spent}</dd></div>
    </dl>
  );
}

export const repairsIn = (data: Data, unit: Unit) =>
  data.repairs.filter((r) => r.unitId === unit.id).sort((a, b) => (b.doneOn ?? b.reportedOn).localeCompare(a.doneOn ?? a.reportedOn) || b.number - a.number);

export const spentOn = (repairs: Repair[]) => {
  const total = repairs.reduce((s, r) => s + (costOf(r) ?? 0), 0);
  return repairs.length ? `${plural(repairs.length, 'repair')}${total ? `, ${money(total)}` : ''}` : t('None');
};

/** Opens from a window on the building. What is broken now comes first. Marking is rare, so it comes last. */
export function UnitDialog({ data, unit, onClose }: { data: Data; unit: Unit; onClose: () => void }) {
  const [typing, setTyping] = useState(false);
  const [story, setStory] = useState<string | null>(null);
  const all = repairsIn(data, unit);
  const open = all.filter((r) => r.status !== 'done').sort((a, b) => Number(b.urgent) - Number(a.urgent));
  const past = all.filter((r) => r.status === 'done');
  const told = all.find((r) => r.id === story);
  return (
    <Dialog wide title={t('Apartment {unit}', { unit: unit.label })} onClose={onClose} typing={typing}>
      <div className="unit-box">
        <div className="unit-main">
          <OpenRepairs data={data} repairs={open} onStory={(r) => setStory(r.id)} />
          <section>
            <h3>{open.length ? t('Before this') : t('Latest repairs')}</h3>
            {past.length ? (
              <ul className="rows">
                {past.slice(0, LATEST).map((r) => (
                  <li key={r.id}><button type="button" className="row-button" onClick={() => setStory(r.id)}>
                    <KindIcon title={r.title} type={r.type} />
                    <span className="grow"><b>{titleShown(r.title)}</b><small>{showDay(r.doneOn!)}{r.workDone && `. ${r.workDone}`}</small></span>
                    {costOf(r) !== null && <span className="num">{money(costOf(r)!)}</span>}<ChevronRight className="go" aria-hidden />
                  </button></li>
                ))}
              </ul>
            ) : <p className="empty">{open.length ? t('Nothing else was repaired here so far.') : t('No repairs here so far.')}</p>}
          </section>
        </div>
        <div className="unit-side">
          <UnitFacts unit={unit} spent={spentOn(all)} />
          {unit.notes && <p className="unit-note">{unit.notes}</p>}
          <a className="button" href={`#unit-${unit.id}`}>{t('Open apartment')} <ArrowRight /></a>
          <Marks data={data} unit={unit} onTyping={setTyping} />
        </div>
      </div>
      {told && <StoryDialog data={data} repair={told} onClose={() => setStory(null)} />}
    </Dialog>
  );
}
