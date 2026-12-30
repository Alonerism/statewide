import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { resetSample, setViewer, useData, useViewer } from '@/data/store';
import { search } from '@/lib/logic';
import { useRoute } from '@/lib/route';
import { Apartments } from '@/screens/Apartments';
import { BuildingPage } from '@/screens/BuildingPage';
import { Home } from '@/screens/Home';
import { Insurance } from '@/screens/Insurance';
import { ManagerApp } from '@/screens/ManagerApp';
import { RepairPage, Repairs } from '@/screens/Repairs';
import { UnitPage } from '@/screens/UnitPage';
import type { Data } from '@/data/types';

function Screen({ data, route }: { data: Data; route: string }) {
  const [page, id = '', ...rest] = route.split('-');
  if (page === 'repairs') return <Repairs data={data} />;
  if (page === 'insurance') return <Insurance data={data} />;
  if (page === 'apartments') return <Apartments data={data} filter={id} />;
  if (page === 'building') {
    const b = data.buildings.find((x) => x.id === id);
    if (b) return <BuildingPage key={b.id} data={data} building={b} tab={rest[0] ?? ''} />;
  }
  if (page === 'unit') {
    const u = data.units.find((x) => x.id === route.slice(5));
    const b = data.buildings.find((x) => x.id === u?.buildingId);
    if (u && b) return <UnitPage key={u.id} data={data} building={b} unit={u} />;
  }
  if (page === 'repair') {
    const r = data.repairs.find((x) => x.id === id);
    if (r) return <RepairPage key={r.id} data={data} repair={r} />;
  }
  if (page !== 'home') return <main className="narrow"><h1>Not found</h1><p>This may have been deleted. <a href="#home">Go to all buildings</a></p></main>;
  return <Home data={data} />;
}

function SearchBox({ data }: { data: Data }) {
  const [text, setText] = useState('');
  const hits = search(data, text);
  return (
    <div className="search" onKeyDown={(e) => e.key === 'Escape' && setText('')}>
      <Search aria-hidden />
      <input id="search" type="search" placeholder="Building, apartment, tenant or repair" aria-label="Search" autoComplete="off" value={text}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { location.hash = hits[0].href; setText(''); } }} />
      {text.trim() && (
        <ul className="hits rows">
          {hits.map((h) => <li key={h.id}><a href={`#${h.href}`} onClick={() => setText('')}><span className="grow"><b>{h.title}</b><small>{h.detail}</small></span></a></li>)}
          {!hits.length && <li className="empty">Nothing matches “{text.trim()}”.</li>}
        </ul>
      )}
    </div>
  );
}

export function App() {
  const data = useData();
  const route = useRoute();
  const viewer = useViewer();
  const manager = data.managers.find((m) => m.id === viewer);
  const page = route.split('-')[0];
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  const tab = (id: string, on: string[]) => ({ href: `#${id}`, 'aria-current': on.includes(page) ? ('page' as const) : undefined });
  const sample = (
    <div className="sample">
      <span>Made-up sample. See it as</span>
      <select aria-label="See it as" value={manager?.id ?? 'office'} onChange={(e) => { setViewer(e.target.value); location.hash = 'home'; }}>
        <option value="office">The office</option>
        {data.managers.map((m) => <option key={m.id} value={m.id}>{m.name}, building manager</option>)}
      </select>
      <button className="quiet" onClick={resetSample}>Start over</button>
    </div>
  );
  if (manager) return <>{sample}<ManagerApp key={manager.id} data={data} manager={manager} route={route} /></>;
  return (
    <>
      {sample}
      <header className="bar">
        <a className="logo" href="#home">StateWide</a>
        <nav aria-label="Main">
          <a {...tab('home', ['home', 'building'])}>Buildings</a>
          <a {...tab('repairs', ['repairs', 'repair'])}>Repairs</a>
          <a {...tab('apartments', ['apartments', 'unit'])}>Apartments</a>
          <a {...tab('insurance', ['insurance'])}>Insurance</a>
        </nav>
        <SearchBox data={data} />
      </header>
      <Screen data={data} route={route} />
    </>
  );
}
