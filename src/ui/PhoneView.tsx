import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, Phone } from 'lucide-react';
import { takeFromPhone } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { jobsOut, unitName } from '@/lib/logic';
import { BuildingName } from '@/ui/BuildingName';
import { t } from '@/lib/language';
import { titleShown } from '@/lib/problems';
import './phoneView.css';

interface Sent { to: string; how: string; text: string; jobs: string[] }

const MOST_JOBS = 6;

/**
 * The view of someone who only uses a phone, shown on a computer inside one. The phone is this same page in a frame, so it
 * is laid out exactly as on a real phone. This page keeps the data. See data/phone.ts for what the two tell each other.
 */
export function PhoneView({ data, viewer, job, title, about, onOpenJob }: { data: Data; viewer: string; job?: Repair; title: string; about: string; onOpenJob: (id: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(data);
  /** What the phone itself just told us. It doesn't need to hear that again. */
  const heard = useRef<unknown>(null);
  const [ready, setReady] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const phone = frame.current?.contentWindow;
      if (!phone || e.source !== phone || !e.data || typeof e.data !== 'object') return;
      if (e.data.kind === 'ready') {
        phone.postMessage({ kind: 'data', data: latest.current }, '*');
        setReady(true);
      }
      if (e.data.kind === 'data') {
        heard.current = e.data.data;
        takeFromPhone(e.data.data as Data);
      }
      if (e.data.kind === 'send') setSent({ ...e.data, jobs: [...String(e.data.text).matchAll(/#job-([\w-]+)/g)].map((m) => m[1]) });
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, []);
  useEffect(() => {
    latest.current = data;
    if (data !== heard.current) frame.current?.contentWindow?.postMessage({ kind: 'data', data }, '*');
  }, [data]);

  const jobs = job ? jobsOut(data) : [];
  const shown = jobs.slice(0, MOST_JOBS);
  const person = (s: Sent) => data.workers?.find((w) => w.phone === s.to || w.email === s.to)?.name ?? data.repairs.find((r) => r.id === s.jobs[0])?.worker ?? s.to;
  return (
    <main className="phone-view">
      <div className="phone-side">
        <h1>{title}</h1>
        <p>{about}</p>
        {job && shown.length > 0 && (
          <>
            <h2>{t('Jobs that are out')}</h2>
            <ul className="rows">
              {shown.map((r) => (
                <li key={r.id}><a href={`#worker-${r.id}`} aria-current={r.id === job.id ? 'true' : undefined}>
                  <span className="grow"><b>{r.worker}</b><small>{titleShown(r.title)}, <BuildingName building={data.buildings.find((b) => b.id === r.buildingId)} />, {unitName(data, r.unitId)}</small></span>
                </a></li>
              ))}
            </ul>
          </>
        )}
        <div role="status">
          {sent && (
            <section className="now-sent">
              {sent.how === 'tel' ? <Phone aria-hidden /> : <MessageSquareText aria-hidden />}
              <h2>{sent.how === 'tel' ? t('A real phone would now call {name}', { name: person(sent) }) : t('{name} would now get this message', { name: person(sent) })}</h2>
              {sent.text && <p className="said">{sent.text.replace(/\s*https?:\/\/\S+/g, '')}</p>}
              {sent.jobs.length > 0 && <button className="primary" onClick={() => onOpenJob(sent.jobs[0])}>{t('See it on the worker’s phone')}</button>}
            </section>
          )}
        </div>
      </div>
      <div className="handset"><iframe ref={frame} className={ready ? '' : 'waiting'} name={`phone-${viewer}`} title={title} allow="clipboard-write" src={`${location.href.split('#')[0]}#${job ? `worker-${job.id}` : 'home'}`} /></div>
    </main>
  );
}
