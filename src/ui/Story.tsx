import type { ReactNode } from 'react';
import { ArrowRight, BadgeCheck, CalendarDays, Check, Inbox, MessageSquareText, RotateCcw, Send, type LucideIcon } from 'lucide-react';
import type { Data, Day, Photo, Repair } from '@/data/types';
import { daysBetween, money, plural, showDay, today } from '@/lib/dates';
import { t } from '@/lib/language';
import { costOf, unitName } from '@/lib/logic';
import { noteShown, titleShown } from '@/lib/problems';
import { Dialog, Status } from './bits';
import { BuildingName } from './BuildingName';
import { KindIcon } from './kind';
import { Photos } from './Photos';
import './story.css';

interface Step { on: Day | null; icon: LucideIcon; title: string; body?: ReactNode; photos?: Photo[]; now?: boolean }

/** Everything that happened with one repair, in order. What nobody wrote down is left out, never guessed. */
function stepsOf(data: Data, r: Repair): Step[] {
  const before = r.photos.filter((p) => !p.after);
  const after = r.photos.filter((p) => p.after);
  const finished = r.finishedOn ?? (r.status === 'done' ? r.doneOn : null);
  const tenant = r.tenant || data.units.find((u) => u.id === r.unitId)?.tenant;
  const facts = [r.worker && t('By {name}', { name: r.worker }), r.cost !== null && t('{cost} in material', { cost: money(r.cost) }), r.hours != null && plural(r.hours, 'hour')].filter(Boolean).join(', ');
  const steps: Step[] = [
    { on: r.reportedOn, icon: Inbox, title: t('Sent in by {name}', { name: t(r.reportedBy) }), photos: before,
      body: <>{r.details && <p>{r.details}</p>}{r.unitId && r.tenant && <small>{t('Tenant: {name}', { name: tenant ?? '' })}</small>}</> },
    ...(r.earlier ?? []).map((v): Step => ({ on: v.on, icon: RotateCcw, title: t('First try did not fix it'),
      body: <><p>{v.workDone || t('No report')}</p><small>{[v.worker, v.cost !== null && money(v.cost), v.hours !== null && plural(v.hours, 'hour'), v.why && t('still wrong: {why}', { why: v.why })].filter(Boolean).join(', ')}</small></> })),
    ...(r.toldOn ? [{ on: r.toldOn, icon: Send, title: t('Sent to {name}', { name: r.worker || t('the worker') }) }] : []),
    ...r.notes.map((n): Step => ({ on: n.on, icon: MessageSquareText, title: noteShown(n.text), body: n.by && <small>{t(n.by)}</small> })),
  ].sort((a, b) => (a.on ?? '').localeCompare(b.on ?? ''));
  if (r.status === 'new') steps.push({ on: null, icon: Send, title: t('Waiting for the office to send it out'), now: true });
  if (r.status === 'scheduled') {
    const late = r.scheduledOn !== null && r.scheduledOn < today();
    steps.push({ on: r.scheduledOn, icon: CalendarDays, now: true, body: r.stuck && <p>{r.stuck}</p>,
      title: r.stuck ? t('{name} can’t finish yet', { name: r.worker || t('The worker') }) : r.scheduledOn ? t(late ? 'The visit was planned, and is not finished' : 'Visit planned') : r.worker ? t('{name} has it, not finished', { name: r.worker }) : t('Sent out, no worker yet') });
  }
  if (finished) steps.push({ on: finished, icon: Check, title: t('Finished#repair'), photos: [...after, ...(r.receipts ?? [])], now: r.status === 'review', body: <>{r.workDone && <p>{r.workDone}</p>}{facts && <small>{facts}</small>}</> });
  else if (r.status === 'review') steps.push({ on: null, icon: Check, title: t('Finished#repair'), now: true, photos: [...after, ...(r.receipts ?? [])], body: <>{r.workDone && <p>{r.workDone}</p>}{facts && <small>{facts}</small>}</> });
  if (r.status === 'review') steps.push({ on: null, icon: BadgeCheck, title: r.managerSays === 'yes' ? t('The manager says it is fixed') : r.managerSays === 'no' ? t('The manager says it is not fixed') : t('Waiting for the weekly check') });
  if (r.status === 'done') steps.push({ on: r.doneOn, icon: BadgeCheck, title: r.approvedBy ? t('Closed by {name}', { name: t(r.approvedBy) }) : t('Closed') });
  return steps;
}

export function Story({ data, repair }: { data: Data; repair: Repair }) {
  return (
    <ol className="story">
      {stepsOf(data, repair).map((s, i) => (
        <li key={i} className={s.now ? 'story-now' : ''}>
          <i aria-hidden><s.icon /></i>
          <div>
            <b>{s.title}</b>{s.on && <time dateTime={s.on}>{showDay(s.on)}</time>}
            {s.body}
            {!!s.photos?.length && <Photos photos={s.photos} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One repair from the day it was sent in to the day it was closed, without leaving the page. */
export function StoryDialog({ data, repair: r, onClose }: { data: Data; repair: Repair; onClose: () => void }) {
  const building = data.buildings.find((b) => b.id === r.buildingId);
  const cost = costOf(r);
  const took = r.doneOn ? daysBetween(r.reportedOn, r.doneOn) : null;
  const pictures = r.photos.length + (r.receipts?.length ?? 0);
  return (
    <Dialog wide title={titleShown(r.title)} onClose={onClose}>
      <div className="story-head">
        <KindIcon title={r.title} type={r.type} hot={r.urgent && r.status !== 'done'} />
        <p className="facts"><BuildingName building={building} />, {unitName(data, r.unitId)}<br />{t('Work order {n}', { n: r.number })}</p>
        <Status repair={r} />
      </div>
      <dl className="story-facts">
        <div><dt>{t('Worker')}</dt><dd>{r.worker || t('Nobody yet')}</dd></div>
        <div><dt>{t('Material')}</dt><dd>{cost === null ? t('Not set') : money(cost)}</dd></div>
        <div><dt>{r.doneOn ? t('Took') : t('Open for')}</dt><dd>{took === 0 ? t('the same day') : plural(took ?? daysBetween(r.reportedOn, today()), 'day')}</dd></div>
      </dl>
      <Story data={data} repair={r} />
      {!pictures && <p className="facts">{t('No photos were sent with this one.')}</p>}
      <p className="story-end"><a className="button" href={`#repair-${r.id}`}>{t('Open the work order')} <ArrowRight /></a></p>
    </Dialog>
  );
}
