import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Data } from '@/data/types';
import { plural } from '@/lib/dates';
import { getAlerts, leaseEnding } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
import { Facade } from '@/ui/Facade';
import { BuildingForm } from '@/ui/forms';

export function Home({ data }: { data: Data }) {
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const alerts = getAlerts(data);
  const shown = all ? alerts : alerts.slice(0, 6);
  const figures: [number, string, string][] = [
    [data.repairs.filter((r) => r.status !== 'done' && r.status !== 'review').length, 'Open repairs', 'repairs'],
    [data.repairs.filter((r) => r.status === 'review').length, 'Finished, need your OK', 'repairs'],
    [data.units.filter((u) => !u.tenant).length, 'Vacant apartments', 'apartments-vacant'],
    [data.units.filter((u) => leaseEnding(u)).length, 'Leases ending soon', 'apartments-ending'],
  ];
  return (
    <main className="home">
      <nav className="figures" aria-label="At a glance">
        {figures.map(([n, label, href]) => <a key={label} href={`#${href}`}><b>{n}</b>{label}</a>)}
      </nav>
      <section>
        <div className="title">
          <h1>Buildings</h1>
          <button onClick={() => setAdding(true)}><Plus /> Add building</button>
        </div>
        <div className="buildings">
          {data.buildings.map((b) => {
            const units = data.units.filter((u) => u.buildingId === b.id);
            const open = data.repairs.filter((r) => r.buildingId === b.id && r.status !== 'done').length;
            return (
              <a key={b.id} className="building" href={`#building-${b.id}`}>
                <Facade data={data} building={b} />
                <span>
                  <b>{b.name}</b>
                  <small>{b.address}</small>
                  <small>{plural(units.length, 'apartment')}, {open ? plural(open, 'open repair') : 'no open repairs'}</small>
                </span>
              </a>
            );
          })}
        </div>
        <p className="legend"><span><i className="window open" /> open repair</span> <span><i className="window urgent" /> urgent</span></p>
      </section>
      <aside>
        <h2>Needs attention</h2>
        {alerts.length ? <AlertList alerts={shown} where={(id) => data.buildings.find((b) => b.id === id)?.name ?? ''} /> : <p className="empty">Nothing is due and no repair is waiting.</p>}
        {alerts.length > 6 && <button className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${alerts.length}`}</button>}
      </aside>
      {adding && <BuildingForm data={data} onClose={() => setAdding(false)} />}
    </main>
  );
}
