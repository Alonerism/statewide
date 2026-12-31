import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '@/data/types';
import { plural } from '@/lib/dates';
import { byName, getAlerts, groupChecks, groupUninsured, leaseEnding } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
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
    [open.filter((r) => r.status !== 'review').length, 'repairs not fixed yet', 'repairs'],
    [open.filter((r) => r.status === 'review').length, 'finished, to check', 'check'],
    [data.units.filter((u) => !u.tenant).length, 'vacant apartments', 'apartments-vacant'],
    // Without any lease dates on file, a 0 here would sound like good news.
    ...(data.units.some((u) => u.leaseEndsOn) ? [[data.units.filter((u) => leaseEnding(u)).length, 'leases ending soon', 'apartments-ending'] as [number, string, string]] : []),
  ];
  return (
    <main className="home">
      <div className="title">
        <div>
          <h1>{hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}</h1>
          <p className="facts">{now ? `${plural(now, 'thing')} ${now === 1 ? 'needs' : 'need'} you now.` : 'Nothing is urgent right now.'} Pick a building to look inside.</p>
        </div>
        <button onClick={() => setAdding(true)}><Plus /> Add building</button>
      </div>
      <section className="buildings" aria-label="Your buildings">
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
                <span className="plate"><b>{b.name}</b><small>{plural(units.length, 'apartment')}</small>{vacant > 0 && <small className="vacant">{vacant} vacant</small>}</span>
              </a>
            );
          })}
          {/* The street goes on to the end of the last row. */}
          <span className="road" aria-hidden><span className="plate" /></span>
        </div>
      </section>

      <div className="beside">
        <section className="todo">
          <h2>What needs you</h2>
          <NotifyMe />
          {alerts.length ? <AlertList alerts={all ? alerts : alerts.slice(0, SHOWN)} where={(id) => data.buildings.find((b) => b.id === id)?.name ?? ''} /> : <p className="empty">You are all caught up.</p>}
          {alerts.length > SHOWN && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${alerts.length}`}</button>}
        </section>
        <nav className="figures" aria-label="At a glance">
          <h2>At a glance</h2>
          {figures.map(([n, label, href]) => <a key={label} href={`#${href}`}><b>{n}</b> {label}</a>)}
        </nav>
      </div>
      {adding && <BuildingForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}
