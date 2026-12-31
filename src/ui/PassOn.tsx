import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { LIVE, createJobLink, removeJobLinks, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { plural, showDay } from '@/lib/dates';
import { addressLine, unitName } from '@/lib/logic';
import { toast } from './toast';

/** Everything a worker needs in one text. */
export function messageFor(data: Data, r: Repair, link: string): string {
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  return [
    `${r.urgent ? 'URGENT: ' : ''}${r.title}`,
    [building.name, addressLine(building), unitName(data, r.unitId)].filter(Boolean).join(', '),
    r.details,
    r.sentBack && `Still wrong: ${r.sentBack}`,
    r.scheduledOn && `Visit: ${showDay(r.scheduledOn)}`,
    unit?.tenant && `Tenant: ${unit.tenant}${unit.phone ? `, ${unit.phone}` : ''}`,
    `Open this to see the job and report back, with photos if you can (también en español): ${link}`,
  ].filter(Boolean).join('\n');
}

/** For the dispatcher, whose own page already has everything. The plain address opens it, so no secret travels in the text. */
function headsUp(data: Data, repairs: Repair[]): string {
  const lines = repairs.map((r) => `- ${r.urgent ? 'URGENT: ' : ''}${r.title}, ${data.buildings.find((b) => b.id === r.buildingId)?.name}, ${unitName(data, r.unitId)}`);
  return [`${plural(repairs.length, 'new job')} for you in StateWide:`, ...lines, `Pick the worker here: ${LIVE ? location.origin : 'https://statewide.example'}`].join('\n');
}

/** Copies the message for whoever sends out the workers, and marks the jobs as passed on. */
export function PassOn({ data, repairs, again = false }: { data: Data; repairs: Repair[]; again?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const [wrong, setWrong] = useState('');
  /** The jobs in the copied message. The list on screen can change before "I sent it" is pressed. */
  const [copiedJobs, setCopiedJobs] = useState<string[]>([]);
  const many = (state === 'idle' ? repairs : copiedJobs).length > 1;
  /** The jobs show up on the dispatcher's page. Without one, the message goes to a worker, with links. */
  const to = data.dispatchers?.[0];
  const mark = () => {
    const sent = data.repairs.filter((r) => copiedJobs.includes(r.id) && r.status === 'new');
    sent.forEach((r) => updateRepair(r.id, { status: 'scheduled' }));
    setState('idle');
    toast(many ? `${sent.length} jobs marked as passed on` : 'Marked as passed on', () => sent.forEach((r) => updateRepair(r.id, { status: 'new' })));
  };
  const copy = async () => {
    setWrong('');
    setCopiedJobs(repairs.map((r) => r.id));
    const message = to ? Promise.resolve(headsUp(data, repairs)) : Promise.all(repairs.map((r) => createJobLink(r.id))).then((links) => {
      setPage(LIVE ? links[0] : `#job-${repairs[0].id}`);
      return repairs.map((r, i) => messageFor(data, r, links[i])).join('\n\n');
    });
    // Safari only copies right after a tap, so it gets the promise now and the text once the links are here.
    const copied = (async () => navigator.clipboard.write([new ClipboardItem({ 'text/plain': message.then((m) => new Blob([m], { type: 'text/plain' })) })]))().then(() => true, () => false);
    try {
      setText(await message);
      setState((await copied) ? 'copied' : 'failed');
    } catch (e) {
      setWrong((e as Error).message);
    }
  };
  if (state === 'idle') {
    return <div className="pass"><button type="button" className={again ? undefined : 'primary'} onClick={() => void copy()}><Copy /> {again ? 'Copy the message again' : many ? `Copy one message with ${repairs.length} jobs` : 'Copy the message'}</button>{wrong && <p role="alert" className="bad">{wrong}</p>}</div>;
  }
  return (
    <div className="pass open">
      <p role="status"><b>{state === 'copied' ? `Copied. Paste it in a text${to ? ` to ${to.name}` : ''}.` : `Copy this and paste it in a text${to ? ` to ${to.name}` : ''}.`}</b></p>
      <textarea readOnly rows={many ? 9 : 6} value={text} aria-label="Message to pass on" onFocus={(e) => e.target.select()} />
      <div className="acts">
        {again ? <button type="button" onClick={() => setState('idle')}>Close</button> : (
          <>
            <button type="button" className="primary" onClick={mark}><Check /> I sent it</button>
            <button type="button" className="quiet" onClick={() => setState('idle')}>Not yet</button>
          </>
        )}
        {!many && !to && <a className="button" href={page} target={LIVE ? '_blank' : undefined} rel="noreferrer">See the worker’s page</a>}
        {!many && LIVE && again && <button type="button" className="quiet" onClick={() => void removeJobLinks(copiedJobs[0]).then(() => { setState('idle'); toast('All links to this job are off'); }, (e: Error) => setWrong(e.message))}>Turn off the links</button>}
      </div>
      {wrong && <p role="alert" className="bad">{wrong}</p>}
      {many && <small>Marks these {plural(copiedJobs.length, 'job')} as passed on.</small>}
    </div>
  );
}
