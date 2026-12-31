import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '@/data/types';
import { plural } from '@/lib/dates';
import { t } from '@/lib/language';
import { byName, getAlerts, groupChecks, groupUninsured, leaseEnding } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
import { vacantIn } from '@/ui/UnitRows';
import { Facade, Key } from '@/ui/Facade';
import { NotifyMe } from '@/ui/UrgentNow';
import { BuildingForm } from '@/ui/forms';

const SHOWN = 5;

/** Up to this many buildings stand large. More of them get smaller, so all fit on the page. */
const FEW = 4;

export function Home({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const alerts = groupChecks(groupUninsured(getAlerts(data)));
  const now = alerts.filter((a) => a.level === 'late').length;
  const hour = new Date().getHours();
  const open = data.repairs.filter((r) => r.status !== 'done');
  const small = data.buildings.length > FEW || data.units.length > FEW * 20;
  const street = [...data.buildings].sort(byName);
  const figures: [number, string, string][] = [
    [open.filter((r) => r.status !== 'review').length, t('repairs not fixed yet'), 'repairs'],
    [open.filter((r) => r.status === 'review').length, t('finished, to check'), 'check'],
    [data.units.filter((u) => !u.tenant).length, t('vacant apartments'), 'apartments-vacant'],
    // Without any lease dates on file, a 0 here would sound like good news.
    ...(data.units.some((u) => u.leaseEndsOn) ? [[data.units.filter((u) => leaseEnding(u)).length, t('leases ending soon'), 'apartments-ending'] as [number, string, string]] : []),
  ];
  return (
    <main className="home">
      <div className="title">
        <div>
          <h1>{t(hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')}</h1>
          <p className="facts">{now === 1 ? t('1 thing needs you now.') : now ? t('{n} things need you now.', { n: now }) : t('Nothing is urgent right now.')} {t('Pick a building to look inside.')}</p>
        </div>
        <button onClick={() => setAdding(true)}><Plus /> {t('Add building')}</button>
      </div>
      <section className="buildings" aria-label={t('Your buildings')}>
        <Key data={data} />
        <div className={`street-row ${small ? 'tight' : ''}`}>
          {street.map((b) => {
            const mine = open.filter((r) => r.buildingId === b.id);
            const units = data.units.filter((u) => u.buildingId === b.id);
            const vacant = units.filter((u) => !u.tenant).length;
            return (
              <a key={b.id} href={`#building-${b.id}`}>
                {mine.length > 0 && <span className={`pin ${mine.some((r) => r.urgent && r.status !== 'review') ? 'urgent' : ''}`} title={plural(mine.length, 'open repair')}>{mine.length}</span>}
                <Facade data={data} building={b} small={small} />
                <span className="plate"><b>{b.name}</b><small>{plural(units.length, 'apartment')}</small>{vacant > 0 && <small className="vacant">{vacantIn(units)}</small>}</span>
              </a>
            );
          })}
          {/* The street goes on to the end of the last row. */}
          <span className="road" aria-hidden><span className="plate" /></span>
        </div>
      </section>

      <div className="beside">
        <section className="todo">
          <h2>{t('What needs you')}</h2>
          <NotifyMe />
          {alerts.length ? <AlertList alerts={all ? alerts : alerts.slice(0, SHOWN)} where={(id) => data.buildings.find((b) => b.id === id)?.name ?? ''} /> : <p className="empty">{t('You are all caught up.')}</p>}
          {alerts.length > SHOWN && <button className="quiet" onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: alerts.length })}</button>}
        </section>
        <nav className="figures" aria-label={t('At a glance')}>
          <h2>{t('At a glance')}</h2>
          {figures.map(([n, label, href]) => <a key={label} href={`#${href}`}><b>{n}</b> {label}</a>)}
        </nav>
      </div>
      {adding && <BuildingForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}
