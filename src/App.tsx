import { useEffect, useState, useSyncExternalStore } from 'react';
import { CircleUserRound, ClipboardCheck, DoorOpen, FileUp, House, Images, MessagesSquare, Plus, Search, ShieldCheck, Wrench } from 'lucide-react';
import { LIVE, finishWork, markStuck, resetSample, setViewer, useData, useSession, useViewer, viewAs } from '@/data/store';
import { MOST_HITS, addressLine, jobsOut, search } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { phone } from '@/data/phone';
import { arriveAt, useRoute } from '@/lib/route';
import { ChoosePassword, EnterWithLink, Loading, SignIn } from '@/screens/Account';
import { Apartments } from '@/screens/Apartments';
import { BuildingPage } from '@/screens/BuildingPage';
import { Check } from '@/screens/Check';
import { DispatchApp } from '@/screens/Dispatch';
import { Found } from '@/screens/Found';
import { Home } from '@/screens/Home';
import { Insurance } from '@/screens/Insurance';
import { JobPage } from '@/screens/Job';
import { LinkedJob } from '@/screens/LinkedJob';
import { ManagerApp } from '@/screens/ManagerApp';
import { People } from '@/screens/People';
import { RepairPage, Repairs } from '@/screens/Repairs';
import { Review } from '@/screens/Review';
import { YardiFiles, YardiReview, useWaitingFiles } from '@/screens/Yardi';
import { Sending } from '@/screens/Sending';
import { UnitPage } from '@/screens/UnitPage';
import { RepairForm } from '@/ui/forms';
import { Logo } from '@/ui/Logo';
import { Toasts } from '@/ui/toast';
import { AddWorker, WorkerList } from '@/ui/Assign';
import { UrgentNow } from '@/ui/UrgentNow';
import { Helper } from '@/ui/Helper';
import { PhoneView } from '@/ui/PhoneView';
import { ViewBar, type View } from '@/ui/ViewBar';
import { Back } from '@/ui/bits';
import { LanguageSwitch } from '@/ui/LanguageSwitch';
import { Speech, languages, useLanguage } from '@/ui/words';
import { ManagerSpeech, managerLanguages } from '@/ui/managerWords';
import type { Data, User } from '@/data/types';
import { t } from '@/lib/language';

function Screen({ data, route }: { data: Data; route: string }) {
  const [page, id = '', ...rest] = route.split('-');
  if (page === 'repairs') return <Repairs data={data} route={route} />;
  if (page === 'workers') return <main className="column"><Back href="repairs-workers">{t('Repairs')}</Back><div className="title"><h1>{t('Workers')}</h1><AddWorker /></div><WorkerList data={data} /></main>;
  if (page === 'check') return <Check key={route} data={data} repairId={route.slice(6)} />;
  if (page === 'people' && LIVE) return <People data={data} />;
  if (page === 'yardi' && LIVE) return id ? <YardiReview key={id} id={route.slice(6)} /> : <YardiFiles />;
  if (page === 'sending') return <Sending data={data} />;
  if (page === 'find') return <Found data={data} find={route.slice(5)} />;
  if (page === 'insurance') return <Insurance data={data} view={id} />;
  if (page === 'review') return <Review data={data} route={route} />;
  if (page === 'apartments') return <Apartments data={data} filter={id} kind={rest.join('-')} />;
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
  if (page === 'worker') return <main className="column"><h1>{t('No open jobs')}</h1><p>{t('A worker’s page shows one job, and nothing is open right now.')}</p></main>;
  if (page !== 'home') return <main className="column"><h1>{t('Not found')}</h1><p>{t('This may have been deleted.')} <a href="#home">{t('Go to all buildings')}</a></p></main>;
  return <Home data={data} />;
}

function SearchBox({ data }: { data: Data }) {
  const [text, setText] = useState('');
  const hits = search(data, text);
  return (
    <div className="search" onKeyDown={(e) => e.key === 'Escape' && setText('')}>
      <Search aria-hidden />
      <input id="search" type="search" placeholder={t('Search buildings, tenants, repairs')} aria-label={t('Search')} autoComplete="off" value={text}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { location.hash = hits[0].href; setText(''); } }} />
      {text.trim() && (
        <ul className="hits rows">
          {hits.slice(0, MOST_HITS).map((h) => <li key={h.id}><a href={`#${h.href}`} onClick={() => setText('')}><span className="grow"><b>{titleShown(h.title)}</b><small>{h.detail}</small></span></a></li>)}
          {hits.length > MOST_HITS && <li className="empty">{t('There are more. Type another word, such as the building.')}</li>}
          {!hits.length && <li className="empty">{t('Nothing matches “{text}”.', { text: text.trim() })}</li>}
        </ul>
      )}
    </div>
  );
}

export function App() {
  // Everything is drawn again in the other language.
  const [language] = useLanguage();
  return <Speech.Provider value={languages[language]}><ManagerSpeech.Provider value={managerLanguages[language]}><Page /></ManagerSpeech.Provider></Speech.Provider>;
}

function Page() {
  const { status, offline } = useSession();
  const route = useRoute();
  if (LIVE && route.startsWith('password-')) return <><Toasts /><ChoosePassword token={route.slice(9)} /></>;
  if (LIVE && route.startsWith('m-')) return <EnterWithLink token={route.slice(2)} />;
  if (LIVE && route.startsWith('job-')) return <LinkedJob key={route} token={route.slice(4)} />;
  if (status === 'loading') return <Loading offline={offline} />;
  if (status === 'signed-out') return <><Toasts /><SignIn /></>;
  return <Office route={route} />;
}

const WIDE = '(min-width: 760px)';
const onWidth = (l: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener('change', l);
  return () => query.removeEventListener('change', l);
};
const useWide = () => useSyncExternalStore(onWidth, () => matchMedia(WIDE).matches);

/** Everything behind the sign-in: the office's screens, or a building manager's. */
function Office({ route }: { route: string }) {
  const { me, viewedBy, users } = useSession();
  const files = useWaitingFiles(route, me?.role === 'office');
  const data = useData();
  const viewer = useViewer();
  const wide = useWide();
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
  const canSwitch = !LIVE || Boolean(viewedBy || me?.owner);
  /** What a worker's link opens, shown from here. A real link has its own page. Without a job in the address, one is picked. */
  const job = !canSwitch || (page !== 'worker' && page !== 'job') ? undefined
    : shown ? data.repairs.find((r) => r.id === shown)
      : jobsOut(data)[0] ?? data.repairs.find((r) => r.status !== 'done');
  // Picking a filter on the Review page changes the address too, but it is still the same page.
  const place = page === 'review' ? route.split('?')[0] : route;
  useEffect(() => {
    scrollTo(0, arriveAt());
  }, [place]);
  // Whoever does the weekly check starts there. Home stays one click away.
  const startsAtCheck = me?.opensOn === 'check';
  useEffect(() => {
    if (startsAtCheck && !location.hash) location.replace('#check');
  }, [startsAtCheck]);
  const tab = (id: string, on: string[]) => ({ href: `#${id}`, 'aria-current': on.includes(page) ? ('page' as const) : undefined });
  const worker = { id: 'worker', does: 'Workers', name: 'Workers' };
  const self = viewedBy?.id ?? me?.id;
  /** The person who sends the workers goes by name, since there is usually only one. */
  const sender = (name = '') => name.trim().split(/\s+/)[0] || 'Sends workers';
  const does = (u: User) => (u.role === 'manager' ? 'Managers' : u.role === 'dispatcher' ? sender(u.name) : 'Office');
  const views: View[] = LIVE ? [
    // The owner's own view leads its group, so a click on Office always comes back to it.
    ...[...new Set(['Office', 'Managers', ...users.filter((u) => u.active && u.role === 'dispatcher').map(does)])].flatMap((d) => users.filter((u) => u.active && does(u) === d).sort((a, b) => Number(b.id === self) - Number(a.id === self))
      .map((u) => ({ id: u.id, does: d, name: u.id === self ? t('{name} (you)', { name: u.name }) : u.name }))),
    worker,
  ] : [
    { id: 'office', does: 'Office', name: 'Office' },
    ...data.managers.map((m) => ({ id: m.id, does: 'Managers', name: m.name })),
    { id: 'dispatch', does: sender(data.dispatchers?.[0]?.name), name: data.dispatchers?.[0]?.name ?? '' },
    worker,
  ];
  const pickLive = async (to: string) => {
    await viewAs(to === 'worker' ? null : to);
    location.hash = to === 'worker' ? 'worker' : users.find((u) => u.id === to)?.opensOn === 'check' ? 'check' : 'home';
  };
  const bar = canSwitch && !phone && (
    <ViewBar views={views} at={job ? 'worker' : LIVE ? me?.id ?? '' : viewer} onPick={(to) => {
      if (LIVE) return void pickLive(to);
      const next = jobsOut(data)[0] ?? data.repairs.find((r) => r.status !== 'done');
      setViewer(to === 'worker' ? 'office' : to);
      location.hash = to === 'worker' ? (next ? `worker-${next.id}` : 'worker') : 'home';
    }}>
      {LIVE ? (viewedBy || job) && <small>{t('Changes are saved under your name')}</small> : sure ? <span><button onClick={() => { resetSample(); setSure(false); }}>{t('Erase my changes')}</button><button className="quiet" onClick={() => setSure(false)}>{t('Keep them')}</button></span> : <button className="quiet" onClick={() => setSure(true)}>{t('Made-up data. Start over')}</button>}
    </ViewBar>
  );
  // On a computer, everyone but the office is shown inside a phone, since that is all they use.
  if (!LIVE && !phone && wide && (job || viewer === 'dispatch' || manager)) {
    const name = job ? '' : (manager?.name ?? data.dispatchers?.[0]?.name ?? '').split(' ')[0];
    return <>{bar}<Toasts /><PhoneView key={job ? `job-${job.id}` : viewer} data={data} viewer={job ? 'office' : viewer} job={job}
      title={job ? t('The worker’s phone') : name ? t('{name}’s phone', { name }) : t('The phone that sends workers')}
      about={job ? t('A worker gets a text with a link. It opens one job, with nothing to install and no password.') : manager ? t('A manager reports a problem here, and says at the end if it is fixed.') : t('Every job the office sends out lands here. Pick a worker and send it.')}
      onOpenJob={(id) => { setViewer('office'); location.hash = `worker-${id}`; }} /></>;
  }
  if (job) {
    const b = data.buildings.find((x) => x.id === job.buildingId)!;
    return <>{bar}<Toasts /><JobPage key={job.id} job={{ ...job, receiptsSent: job.receipts?.length, building: b.name, address: addressLine(b), unit: data.units.find((u) => u.id === job.unitId)?.label ?? '' }} onSend={(work, photos) => finishWork(job.id, work, photos)} onStuck={async (reason) => { markStuck(job.id, reason); return true; }} /></>;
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
          <button className="orange" onClick={() => setAdding(true)}><Plus /> {t('New repair')}</button>
          <nav aria-label={t('Main')}>
            <a {...tab('home', ['home', 'building'])}><House /> {t('Home')}</a>
            <a {...tab('repairs', ['repairs', 'repair', 'workers', 'find'])}><Wrench /> {t('Repairs')}{fresh > 0 && <em aria-label={t('{n} new requests to send out', { n: fresh })}>{fresh}</em>}</a>
            <a {...tab('check', ['check'])}><ClipboardCheck /> <span className="wide">{t('Weekly check')}</span><span className="narrow">{t('Check')}</span>{waiting > 0 && <em aria-label={t('{n} to check', { n: waiting })}>{waiting}</em>}</a>
            <a {...tab('apartments', ['apartments', 'unit'])}><DoorOpen /> {t('Apartments')}</a>
            <a {...tab('insurance', ['insurance'])}><ShieldCheck /> {t('Insurance')}</a>
            <a {...tab('review', ['review'])}><Images /> {t('Review')}</a>
          </nav>
        </header>
        <div className="page">
          {page !== 'home' && <UrgentNow data={data} />}
          <div className="bar">
            <SearchBox data={data} />
            <nav aria-label={t('Office')}>
              <LanguageSwitch />
              <a className={`button quiet to-sending ${data.sending?.failed ? 'wrong' : ''}`} href="#sending" aria-label={data.sending?.failed ? t('Texts and emails, {n} did not arrive', { n: data.sending.failed }) : t('Texts and emails')}><MessagesSquare /> <span>{t('Messages')}</span>{!!data.sending?.failed && <em>{data.sending.failed}</em>}</a>
              {me && <>
                <a className="button quiet" href="#yardi" aria-label={files ? t('Yardi files, {n} waiting', { n: files }) : t('Yardi files')}><FileUp /> <span>Yardi</span>{files > 0 && <em>{files}</em>}</a>
                <a className="button quiet" href="#people" aria-label={t('People')}><CircleUserRound /> <span>{t('People')}</span></a>
              </>}
            </nav>
          </div>
          <Screen data={data} route={route} />
        </div>
      </div>
      {adding && <RepairForm data={data} buildingId={buildingId} unitId={unit?.id} onClose={() => setAdding(false)} />}
      <Helper data={data} route={route} />
    </>
  );
}
