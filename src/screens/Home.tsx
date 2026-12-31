import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '@/data/types';
import { plural } from '@/lib/dates';
import { t } from '@/lib/language';
import { byName, codeName, getAlerts, groupChecks, groupUninsured, leaseEnding } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
import { BuildingName } from '@/ui/BuildingName';
import { vacantIn } from '@/ui/UnitRows';
import { Facade, Key, Sky } from '@/ui/Facade';
import { NotifyMe, UrgentNow } from '@/ui/UrgentNow';
import { BuildingForm } from '@/ui/forms';
import '@/ui/home.css';

const SHOWN = 6;

/** The most buildings side by side. More of them stand in rows of about the same length. */
const SIDE_BY_SIDE = 9;

export function Home({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const alerts = groupChecks(groupUninsured(getAlerts(data)));
  const now = alerts.filter((a) => a.level === 'late').length;
  const hour = new Date().getHours();
  const open = data.repairs.filter((r) => r.status !== 'done');
  const street = [...data.buildings].sort(byName);
  const across = Math.max(1, Math.ceil(street.length / Math.max(1, Math.ceil(street.length / SIDE_BY_SIDE))));
  const missing = (across - (street.length % across)) % across;
  const figures: [number, string, string][] = [
    [open.filter((r) => r.status !== 'review').length, t('repairs not fixed yet'), 'repairs'],
    [open.filter((r) => r.status === 'review').length, t('finished, to check'), 'check'],
    [data.units.filter((u) => !u.tenant).length, t('vacant apartments'), 'apartments-vacant'],
    // Without any lease dates on file, a 0 here would sound like good news.
    ...(data.units.some((u) => u.leaseEndsOn) ? [[data.units.filter((u) => leaseEnding(u)).length, t('leases ending soon'), 'apartments-ending'] as [number, string, string]] : []),
  ];
  return (
    <main className="home-page">
      <section className="skyline">
        <Sky />
        <header>
          <div>
            <h1>{t(hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')}</h1>
            <p>{now === 1 ? t('1 thing needs you now.') : now ? t('{n} things need you now.', { n: now }) : t('Nothing is urgent right now.')}</p>
          </div>
          <nav className="glance" aria-label={t('At a glance')}>
            {figures.map(([n, label, href]) => <a key={label} href={`#${href}`}><b>{n}</b><span>{label}</span></a>)}
          </nav>
        </header>
        <UrgentNow data={data} />
        <div className="avenue" style={{ '--across': across } as React.CSSProperties} role="group" aria-label={t('Your buildings')}>
          {street.map((b) => {
            const mine = open.filter((r) => r.buildingId === b.id);
            const units = data.units.filter((u) => u.buildingId === b.id);
            const vacant = units.filter((u) => !u.tenant).length;
            return (
              <a key={b.id} href={`#building-${b.id}`}>
                <div>
                  {mine.length > 0 && <span className={`pin ${mine.some((r) => r.urgent && r.status !== 'review') ? 'urgent' : ''}`} title={plural(mine.length, 'open repair')}>{mine.length}</span>}
                  <Facade data={data} building={b} small />
                </div>
                <span className="house-sign">
                  <BuildingName building={b} stacked />
                  <small>{plural(units.length, 'apartment')}</small>
                  {vacant > 0 && <small className="vacant">{vacantIn(units)}</small>}
                </span>
              </a>
            );
          })}
          {/* The street goes on to the end of the last row. */}
          {missing > 0 && <span className="park" style={{ gridColumn: `span ${missing}` }} aria-hidden><span><i /><i /><i /></span></span>}
        </div>
      </section>
      <div className="under-street">
        <Key data={data} />
        <button className="quiet" onClick={() => setAdding(true)}><Plus /> {t('Add building')}</button>
      </div>

      <section className="todo needs">
        <h2>{t('What needs you')}</h2>
        <NotifyMe />
        {alerts.length ? <AlertList alerts={all ? alerts : alerts.slice(0, SHOWN)} where={(id) => codeOf(data, id)} /> : <p className="empty">{t('You are all caught up.')}</p>}
        {alerts.length > SHOWN && <button className="quiet" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: alerts.length })}</button>}
      </section>
      {adding && <BuildingForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}

const codeOf = (data: Data, id: string) => codeName(data.buildings.find((b) => b.id === id));
