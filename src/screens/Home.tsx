import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '@/data/types';
import { plural } from '@/lib/dates';
import { byName, getAlerts, groupChecks, groupUninsured, leaseEnding } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
import { Facade, Key, Sky } from '@/ui/Facade';
import { NotifyMe } from '@/ui/UrgentNow';
import { BuildingForm } from '@/ui/forms';

const SHOWN = 5;

/** With more buildings than this, the street is one row of the busiest, so what needs attention stays on the first screen. */
const MANY = 8;
const ROW = 4;

export function Home({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const [whole, setWhole] = useState(false);
  const [all, setAll] = useState(false);
  const alerts = groupChecks(groupUninsured(getAlerts(data)));
  const now = alerts.filter((a) => a.level === 'late').length;
  const hour = new Date().getHours();
  const open = data.repairs.filter((r) => r.status !== 'done');
  const work = (id: string) => open.filter((r) => r.buildingId === id).reduce((n, r) => n + (r.urgent ? 100 : 1), 0);
  const many = data.buildings.length > MANY;
  const sorted = [...data.buildings].sort(byName);
  const street = !many ? data.buildings : whole ? sorted : sorted.sort((a, b) => work(b.id) - work(a.id)).slice(0, ROW);
  const figures: [number, string, string][] = [
    [open.filter((r) => r.status !== 'review').length, 'repairs not fixed yet', 'repairs'],
    [open.filter((r) => r.status === 'review').length, 'finished, to check', 'check'],
    [data.units.filter((u) => !u.tenant).length, 'vacant apartments', 'apartments-vacant'],
    // Without any lease dates on file, a 0 here would sound like good news.
    ...(data.units.some((u) => u.leaseEndsOn) ? [[data.units.filter((u) => leaseEnding(u)).length, 'leases ending soon', 'apartments-ending'] as [number, string, string]] : []),
  ];
  return (
    <main className="home">
      <section className={whole ? 'scene whole' : 'scene'} aria-label="Your buildings">
        <Sky />
        <div className="scene-head">
          <div>
            <h1>{hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}</h1>
            <p>{now ? `${plural(now, 'thing')} ${now === 1 ? 'needs' : 'need'} you now.` : 'Nothing is urgent right now.'} Pick a building to look inside.</p>
          </div>
          <div className="acts">
            {many && <button onClick={() => setWhole(!whole)}>{whole ? 'Show only the busiest' : `See all ${data.buildings.length} buildings`}</button>}
            <button onClick={() => setAdding(true)}><Plus /> Add building</button>
          </div>
        </div>
        <div className="street-row">
          {street.map((b) => {
            const mine = open.filter((r) => r.buildingId === b.id);
            return (
              <a key={b.id} href={`#building-${b.id}`}>
                {mine.length > 0 && <span className={`pin ${mine.some((r) => r.urgent && r.status !== 'review') ? 'urgent' : ''}`} title={plural(mine.length, 'open repair')}>{mine.length}</span>}
                <Facade data={data} building={b} small={many} />
                <span className="plate"><b>{b.name}</b><small>{plural(data.units.filter((u) => u.buildingId === b.id).length, 'apartment')}</small></span>
              </a>
            );
          })}
        </div>
        <Key />
      </section>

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
      {adding && <BuildingForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}
