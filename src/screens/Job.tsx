import { useState } from 'react';
import { CircleCheck } from 'lucide-react';
import type { Work } from '@/data/store';
import type { Photo, Repair } from '@/data/types';
import { Logo } from '@/ui/Logo';
import { Photos } from '@/ui/Photos';
import { WorkForm } from '@/ui/forms';

/** What a worker's link shows. No tenant, rent or other jobs: anyone holding the link can open it. */
export type Job = Pick<Repair, 'id' | 'number' | 'title' | 'details' | 'urgent' | 'sentBack' | 'status' | 'workDone' | 'cost' | 'hours' | 'worker' | 'photos'> & {
  building: string; address: string; unit: string;
};

/** One job on one page, with nothing to sign in to. */
export function JobPage({ job, onSend }: { job: Job; onSend: (work: Work, photos: Photo[]) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const sent = job.status === 'review' && !editing;
  return (
    <>
      <header className="top"><span className="logo"><Logo /> StateWide</span><span>Job {job.number}</span></header>
      <main className="phone">
        {(sent || job.status === 'done') && (
          <section className="hello thanks">
            <CircleCheck />
            <h1>{job.status === 'done' ? 'This job is closed' : 'Sent. Thank you!'}</h1>
            <p>{job.status === 'done' ? 'There is nothing left to do here.' : 'The office has your report. You can close this page.'}</p>
            {sent && <button onClick={() => setEditing(true)}>Change something</button>}
          </section>
        )}
        <h1>{job.title}</h1>
        <p className="facts">{job.urgent && <><span className="tag urgent">Urgent</span> </>}<b>{job.building}, {job.unit}</b>{job.address && <><br />{job.address}</>}</p>
        {job.sentBack && job.status !== 'review' && <p className="note back-note"><b>Still wrong</b><br />{job.sentBack}</p>}
        {job.details && <p className="report">{job.details}</p>}
        <Photos photos={job.photos} />
        {job.status !== 'done' && !sent && (
          <div className="card">
            <h2>Your report</h2>
            <p className="facts">Take the photo before when you get there. It stays on this phone until you send the report.</p>
            <WorkForm repair={job} store={`statewide-job-${job.id}`} submit="Send to the office" onSend={async (work, photos) => {
              const ok = await onSend(work, photos);
              if (ok) { setEditing(false); scrollTo(0, 0); }
              return ok;
            }} />
          </div>
        )}
      </main>
    </>
  );
}
