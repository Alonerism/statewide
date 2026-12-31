import { useEffect, useMemo, useState } from 'react';
import { openJob, type Job } from '@/data/job';
import { Refused, Unreachable } from '@/data/sync';
import { today } from '@/lib/dates';
import { languages, useLanguage } from '@/ui/words';
import { Front } from './Account';
import { JobPage } from './Job';

/** The worker's page, opened from a link in a text message. Works on its own, without anyone signed in. */
export function LinkedJob({ token }: { token: string }) {
  const link = useMemo(() => openJob(token), [token]);
  const [job, setJob] = useState<Job | null>(null);
  const [problem, setProblem] = useState<Error | null>(null);
  const [tries, setTries] = useState(0);
  const w = languages[useLanguage()[0]];
  useEffect(() => {
    link.load().then(setJob, setProblem);
  }, [link, tries]);

  if (problem) {
    const status = problem instanceof Refused ? problem.status : 0;
    const [title, more] = problem instanceof Unreachable ? [w.noSignal, w.noSignalMore] : status === 409 ? [w.finished, w.finishedMore] : [w.noOpen, status === 401 ? w.oldLink : w.notNow];
    return (
      <Front title={title}>
        <p role="alert">{more}</p>
        {![401, 409].includes(status) && <button className="primary" onClick={() => { setProblem(null); setTries(tries + 1); }}>{w.again}</button>}
      </Front>
    );
  }
  if (!job) return <Front title={w.opening}><p role="status">{w.moment}</p></Front>;
  return (
    <JobPage job={{ ...job, id: String(job.number), address: job.address === job.building ? '' : job.address }}
      onSend={async (work, photos) => {
        try {
          setJob(await link.report({ ...work, on: job.status === 'review' && job.finishedOn ? job.finishedOn : today(), knew: job.status }, photos));
          return true;
        } catch (e) {
          // Closed or turned off meanwhile. Anything else can be tried again.
          if (e instanceof Refused && [401, 409].includes(e.status)) setProblem(e);
          return false;
        }
      }}
      onStuck={async (reason) => {
        try {
          setJob(await link.stuck(reason));
          return true;
        } catch (e) {
          if (e instanceof Refused && [401, 409].includes(e.status)) setProblem(e);
          return false;
        }
      }} />
  );
}
