import { useEffect, useMemo, useState } from 'react';
import { openJob, type Job } from '@/data/job';
import { Refused, Unreachable } from '@/data/sync';
import { today } from '@/lib/dates';
import { Front, Loading } from './Account';
import { JobPage } from './Job';

/** The worker's page, opened from a link in a text message. Works on its own, without anyone signed in. */
export function LinkedJob({ token }: { token: string }) {
  const link = useMemo(() => openJob(token), [token]);
  const [job, setJob] = useState<Job | null>(null);
  const [problem, setProblem] = useState<Error | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    link.load().then(setJob, setProblem);
  }, [link, tries]);

  if (problem) {
    return (
      <Front title={problem instanceof Unreachable ? 'No connection' : 'This job can not be opened'}>
        <p role="alert">{problem.message}</p>
        {problem instanceof Unreachable && <button className="primary" onClick={() => { setProblem(null); setTries(tries + 1); }}>Try again</button>}
      </Front>
    );
  }
  if (!job) return <Loading offline={false} />;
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
