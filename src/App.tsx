import { useEffect, useState } from 'react';
import { CircleUserRound, ClipboardCheck, DoorOpen, FileUp, House, Plus, Search, ShieldCheck, Wrench } from 'lucide-react';
import { LIVE, finishWork, resetSample, setViewer, useData, useSession, useViewer } from '@/data/store';
import { addressLine, search, unitName } from '@/lib/logic';
import { useRoute } from '@/lib/route';
import { ChoosePassword, EnterWithLink, Loading, SignIn } from '@/screens/Account';
import { Apartments } from '@/screens/Apartments';
import { BuildingPage } from '@/screens/BuildingPage';
import { Check } from '@/screens/Check';
import { DispatchApp } from '@/screens/Dispatch';
import { Home } from '@/screens/Home';
import { Insurance } from '@/screens/Insurance';
import { JobPage } from '@/screens/Job';
import { LinkedJob } from '@/screens/LinkedJob';
import { ManagerApp } from '@/screens/ManagerApp';
import { People } from '@/screens/People';
import { RepairPage, Repairs } from '@/screens/Repairs';
import { YardiFiles, YardiReview, useWaitingFiles } from '@/screens/Yardi';
import { UnitPage } from '@/screens/UnitPage';
import { RepairForm } from '@/ui/forms';
import { Logo } from '@/ui/Logo';
import { Toasts } from '@/ui/toast';
import { AddWorker, WorkerList } from '@/ui/Assign';
import { ViewBar, type View } from '@/ui/ViewBar';
import { Back } from '@/ui/bits';
import type { Data } from '@/data/types';

function Screen({ data, route }: { data: Data; route: string }) {
  const [page, id = '', ...rest] = route.split('-');
  if (page === 'repairs') return <Repairs data={data} view={id} />;
  if (page === 'workers') return <main className="column"><Back href="repairs-workers">Repairs</Back><div className="title"><h1>Workers</h1><AddWorker /></div><WorkerList data={data} /></main>;
  if (page === 'check') return <Check data={data} />;
  if (page === 'people' && LIVE) return <People data={data} />;
  if (page === 'yardi' && LIVE) return id ? <YardiReview key={id} id={route.slice(6)} /> : <YardiFiles />;
  if (page === 'insurance') return <Insurance data={data} view={id} />;
  if (page === 'apartments') return <Apartments data={data} filter={id} />;
  if (page === 'building') {
    const b = data.buildings.find((x) => x.id === id);
    if (b) return <BuildingPage key={b.id} data={data} building={b} tab={rest[0] ?? ''} />;
  }
  if (page === 'unit') {
    const u = data.units.find((x) => x.id === route.slice(5).replace(/-compare$/, ''));
    const b = data.buildings.find((x) => x.id === u?.buildingId);
    if (u && b) return <UnitPage key={u.id} data={data} building={b} unit={u} compare={route.endsWith('-compare')} />;
  }
  if (page === 'repair') {
    const r = data.repairs.find((x) => x.id === id);
    if (r) return <RepairPage key={r.id} data={data} repair={r} />;
  }
  if (page !== 'home') return <main className="column"><h1>Not found</h1><p>This may have been deleted. <a href="#home">Go to all buildings</a></p></main>;
  return <Home data={data} />;
}

function SearchBox({ data }: { data: Data }) {
  const [text, setText] = useState('');
  const hits = search(data, text);
  return (
    <div className="search" onKeyDown={(e) => e.key === 'Escape' && setText('')}>
      <Search aria-hidden />
      <input id="search" type="search" placeholder="Search buildings, tenants, repairs" aria-label="Search" autoComplete="off" value={text}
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
  const { status, offline } = useSession();
  const route = useRoute();
  if (LIVE && route.startsWith('password-')) return <><Toasts /><ChoosePassword token={route.slice(9)} /></>;
  if (LIVE && route.startsWith('m-')) return <EnterWithLink token={route.slice(2)} />;
  if (LIVE && route.startsWith('job-')) return <LinkedJob key={route} token={route.slice(4)} />;
  if (status === 'loading') return <Loading offline={offline} />;
  if (status === 'signed-out') return <><Toasts /><SignIn /></>;
  return <Office route={route} />;
}

/** Everything behind the sign-in: the office's screens, or a building manager's. */
function Office({ route }: { route: string }) {
  const { me } = useSession();
  const files = useWaitingFiles(route, me?.role === 'office');
  const data = useData();
  const viewer = useViewer();
  const manager = data.managers.find((m) => m.id === viewer);
  const page = route.split('-')[0];
  const [sure, setSure] = useState(false);
  const [adding, setAdding] = useState(false);
  /** New repairs start from the building or apartment on screen. */
  const [, shown = ''] = route.split(/-(.*)/);
  const unit = page === 'unit' ? data.units.find((u) => u.id === shown.replace(/-compare$/, '')) : undefined;
  const buildingId = unit?.buildingId ?? (page === 'building' ? shown.split('-')[0] : undefined);
  const count = (status: string) => data.repairs.filter((r) => r.status === status).length;
  const fresh = count('new');
  const waiting = count('review');
  /** What a worker's link opens, shown from here. A real link has its own page. */
  const job = page === 'worker' || page === 'job' ? data.repairs.find((r) => r.id === shown) : undefined;
  useEffect(() => {
    scrollTo(0, 0);
  }, [route]);
  // Whoever does the weekly check starts there. Home stays one click away.
  const startsAtCheck = me?.opensOn === 'check';
  useEffect(() => {
    if (startsAtCheck && !location.hash) location.replace('#check');
  }, [startsAtCheck]);
  const tab = (id: string, on: string[]) => ({ href: `#${id}`, 'aria-current': on.includes(page) ? ('page' as const) : undefined });
  const views: View[] = [
    { id: 'office', does: 'Office', name: 'Office' },
    ...data.managers.map((m) => ({ id: m.id, does: 'Manager', name: m.name })),
    { id: 'dispatch', does: 'Sends workers', name: 'Sends workers' },
    { id: 'worker', does: 'Worker', name: 'Worker' },
    { id: 'check', does: 'Weekly check', name: 'Weekly check' },
  ];
  const bar = (!LIVE || me?.owner) && (
    <ViewBar views={views} at={job ? 'worker' : viewer === 'office' && page === 'check' ? 'check' : viewer} onPick={(to) => {
      const next = data.repairs.find((r) => r.status === 'scheduled' && r.worker) ?? data.repairs.find((r) => r.status !== 'done');
      setViewer(to === 'worker' || to === 'check' ? 'office' : to);
      location.hash = to === 'check' ? 'check' : to === 'worker' && next ? `worker-${next.id}` : 'home';
    }}>
      {LIVE ? <small>Saved under your name</small> : sure ? <span><button onClick={() => { resetSample(); setSure(false); }}>Erase my changes</button><button className="quiet" onClick={() => setSure(false)}>Keep them</button></span> : <button className="quiet" onClick={() => setSure(true)}>Made-up data. Start over</button>}
    </ViewBar>
  );
  if (job) {
    const b = data.buildings.find((x) => x.id === job.buildingId)!;
    return <>{bar}<Toasts /><JobPage key={job.id} job={{ ...job, building: b.name, address: addressLine(b), unit: unitName(data, job.unitId) }} onSend={(work, photos) => finishWork(job.id, work, photos)} /></>;
  }
  if (viewer === 'dispatch') return <>{bar}<Toasts /><DispatchApp data={data} route={route} /></>;
  if (manager) return <>{bar}<Toasts /><ManagerApp key={manager.id} data={data} manager={manager} route={route} /></>;
  return (
    <>
      {bar}
      <Toasts />
      <div className="shell">
        <header className="side">
          <a className="logo" href="#home"><Logo /> StateWide</a>
          <button className="orange" onClick={() => setAdding(true)}><Plus /> New repair</button>
          <nav aria-label="Main">
            <a {...tab('home', ['home', 'building'])}><House /> Home</a>
            <a {...tab('repairs', ['repairs', 'repair', 'workers'])}><Wrench /> Repairs{fresh > 0 && <em aria-label={`${fresh} to pass on`}>{fresh}</em>}</a>
            <a {...tab('check', ['check'])}><ClipboardCheck /> Weekly check{waiting > 0 && <em aria-label={`${waiting} to check`}>{waiting}</em>}</a>
            <a {...tab('apartments', ['apartments', 'unit'])}><DoorOpen /> Apartments</a>
            <a {...tab('insurance', ['insurance'])}><ShieldCheck /> Insurance</a>
          </nav>
        </header>
        <div className="page">
          <div className="bar">
            <SearchBox data={data} />
            {me && (
              <nav aria-label="Office">
                <a className="button quiet" href="#yardi" aria-label={`Yardi files${files ? `, ${files} waiting` : ''}`}><FileUp /> <span>Yardi</span>{files > 0 && <em>{files}</em>}</a>
                <a className="button quiet" href="#people" aria-label="People"><CircleUserRound /> <span>People</span></a>
              </nav>
            )}
          </div>
          <Screen data={data} route={route} />
        </div>
      </div>
      {adding && <RepairForm data={data} buildingId={buildingId} unitId={unit?.id} onClose={() => setAdding(false)} />}
    </>
  );
}
