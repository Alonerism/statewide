import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { LIVE, createJobLink, removeJobLinks, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { plural, showDay } from '@/lib/dates';
import { addressLine, unitName } from '@/lib/logic';
import { toast } from './toast';

/** Everything a worker needs in one text. */
function messageFor(data: Data, r: Repair, link: string): string {
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  return [
    `${r.urgent ? 'URGENT: ' : ''}${r.title}`,
    [building.name, addressLine(building), unitName(data, r.unitId)].filter(Boolean).join(', '),
    r.details,
    r.sentBack && `Still wrong: ${r.sentBack}`,
    r.scheduledOn && `Visit: ${showDay(r.scheduledOn)}`,
    unit?.tenant && `Tenant: ${unit.tenant}${unit.phone ? `, ${unit.phone}` : ''}`,
    `When it is fixed, open this: ${link}`,
  ].filter(Boolean).join('\n');
}

/** Copies the message for whoever sends out the workers, and marks the jobs as passed on. */
export function PassOn({ data, repairs, again = false }: { data: Data; repairs: Repair[]; again?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const [wrong, setWrong] = useState('');
  const many = repairs.length > 1;
  const mark = () => {
    repairs.filter((r) => r.status === 'new').forEach((r) => updateRepair(r.id, { status: 'scheduled' }));
    toast(many ? `${repairs.length} jobs marked as passed on` : 'Marked as passed on');
  };
  const copy = async () => {
    setWrong('');
    const message = Promise.all(repairs.map((r) => createJobLink(r.id))).then((links) => {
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
    return <div className="pass"><button type="button" className={again ? undefined : 'primary'} onClick={() => void copy()}><Copy /> {again ? 'Copy the message again' : many ? `Copy one message with all ${repairs.length}` : 'Copy the message'}</button>{wrong && <p role="alert" className="bad">{wrong}</p>}</div>;
  }
  return (
    <div className="pass open">
      <p role="status"><b>{state === 'copied' ? 'Copied. Paste it in a text.' : 'Copy this and paste it in a text.'}</b></p>
      <textarea readOnly rows={many ? 9 : 6} value={text} aria-label="Message to pass on" onFocus={(e) => e.target.select()} />
      <div className="acts">
        {again ? <button type="button" onClick={() => setState('idle')}>Close</button> : (
          <>
            <button type="button" className="primary" onClick={mark}><Check /> I sent it</button>
            <button type="button" className="quiet" onClick={() => setState('idle')}>Not yet</button>
          </>
        )}
        {!many && <a className="button" href={page} target={LIVE ? '_blank' : undefined} rel="noreferrer">See the worker’s page</a>}
        {!many && LIVE && again && <button type="button" className="quiet" onClick={() => void removeJobLinks(repairs[0].id).then(() => { setState('idle'); toast('All links to this job are off'); }, (e: Error) => setWrong(e.message))}>Turn off the links</button>}
      </div>
      {wrong && <p role="alert" className="bad">{wrong}</p>}
      {many && <small>Marks {plural(repairs.length, 'job')} as passed on.</small>}
    </div>
  );
}
