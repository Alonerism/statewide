import { useState } from 'react';
import { CircleCheck, MapPin } from 'lucide-react';
import type { Work } from '@/data/store';
import type { Photo, Repair } from '@/data/types';
import { showDay } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { Field, Form } from '@/ui/bits';
import { Logo } from '@/ui/Logo';
import { Photos } from '@/ui/Photos';
import { WorkForm } from '@/ui/forms';
import { useKept } from '@/ui/useKept';
import { Speech, languages, useLanguage } from '@/ui/words';
import './job.css';

/** What a worker's link shows. No tenant, rent or other jobs: anyone holding the link can open it. */
export type Job = Pick<Repair, 'id' | 'number' | 'title' | 'details' | 'urgent' | 'sentBack' | 'status' | 'workDone' | 'cost' | 'hours' | 'worker' | 'photos' | 'scheduledOn' | 'stuck'> & {
  building: string; address: string;
  /** The apartment, or empty for the whole building. */
  unit: string;
  receiptsSent?: number;
};

/** One job on one page, with nothing to sign in to. */
export function JobPage({ job, onSend, onStuck }: { job: Job; onSend: (work: Work, photos: Photo[]) => Promise<boolean>; onStuck: (reason: string) => Promise<boolean> }) {
  const [language, setLanguage] = useLanguage();
  const w = languages[language];
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useKept<string | null>(`statewide-job-${job.id}-stuck`, null);
  const [failed, setFailed] = useState(false);
  const visit = job.status !== 'review' && job.status !== 'done' && job.scheduledOn;
  const sent = job.status === 'review' && !editing;
  return (
    <Speech.Provider value={w}>
      <div lang={language}>
        <header className="top"><span className="logo"><Logo /> StateWide</span><span className="words">{w.job} {job.number} <button className="quiet" onClick={() => setLanguage(language === 'es' ? 'en' : 'es')}>{w.switchTo}</button></span></header>
        <main className="phone">
          {(sent || job.status === 'done') && (
            <section className="hello thanks">
              <CircleCheck />
              <h1>{job.status === 'done' ? w.closed : w.thanks}</h1>
              <p>{job.status === 'done' ? w.closedMore : w.thanksMore}</p>
              {sent && <button onClick={() => setEditing(true)}>{w.change}</button>}
            </section>
          )}
          <h1>{titleShown(job.title)}</h1>
          {(job.urgent || visit) && <p className="facts">{job.urgent && <span className="tag urgent">{w.urgent}</span>} {visit && <>{w.visit}: {showDay(visit, false, language)}</>}</p>}
          {/* Opens the maps app, or the map in the browser. Some buildings are named after their address. */}
          <a className="directions" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address || job.building)}`} target="_blank" rel="noreferrer">
            <MapPin aria-hidden /><span><b>{job.building}, {job.unit ? `${w.apt} ${job.unit}` : w.whole}</b>{job.address && <small>{job.address}</small>}<small className="go">{w.directions}</small></span>
          </a>
          {job.sentBack && job.status !== 'review' && <p className="note back-note"><b>{w.stillWrong}</b><br />{job.sentBack}</p>}
          {job.details && <p className="report">{job.details}</p>}
          <Photos photos={job.photos} />
          {job.status !== 'done' && !sent && (
            <>
              {job.stuck && <p className="note"><b>{w.told}</b><br />{job.stuck}<br />{w.toldMore}</p>}
              <div className="card">
                <h2>{w.report}</h2>
                <p className="facts">{w.firstPhoto}</p>
                <WorkForm repair={job} store={`statewide-job-${job.id}`} receiptsSent={job.receiptsSent} submit={w.send} onSend={async (work, photos) => {
                  const ok = await onSend(work, photos);
                  if (ok) { setEditing(false); scrollTo(0, 0); }
                  return ok;
                }} />
                {job.status !== 'review' && reason === null && <button className="link not-today" onClick={() => setReason('')}>{w.cantFinish}</button>}
              </div>
              {job.status !== 'review' && reason !== null && (
                <div className="card">
                  <h2>{w.cantFinish}</h2>
                  <Form submit={w.tell} aside={<button type="button" className="quiet" onClick={() => setReason(null)}>{w.cancel}</button>} onSubmit={async () => {
                    setFailed(false);
                    if (!await onStuck(reason.trim())) return setFailed(true);
                    setReason(null);
                    scrollTo(0, 0);
                  }}>
                    <Field label={w.why} required rows={2} value={reason} onChange={setReason} hint={w.whyHint} autoFocus />
                    {failed && <p role="alert" className="bad">{w.failed}</p>}
                  </Form>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </Speech.Provider>
  );
}
