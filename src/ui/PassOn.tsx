import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { LINKS, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { plural, showDay } from '@/lib/dates';
import { addressLine, unitName } from '@/lib/logic';
import { toast } from './toast';

/** The sample has no real address to open, so its links only show what one looks like. */
const linkTo = (r: Repair) => `https://statewide.example/#job-${r.id}`;

/** Everything a worker needs in one text. */
function messageFor(data: Data, r: Repair): string {
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  return [
    `${r.urgent ? 'URGENT: ' : ''}${r.title}`,
    [building.name, addressLine(building), unitName(data, r.unitId)].filter(Boolean).join(', '),
    r.details,
    r.sentBack && `Still wrong: ${r.sentBack}`,
    r.scheduledOn && `Visit: ${showDay(r.scheduledOn)}`,
    unit?.tenant && `Tenant: ${unit.tenant}${unit.phone ? `, ${unit.phone}` : ''}`,
    LINKS && `When it is fixed, open this: ${linkTo(r)}`,
  ].filter(Boolean).join('\n');
}

/** Copies the message for whoever sends out the workers, and marks the jobs as passed on. */
export function PassOn({ data, repairs, again = false }: { data: Data; repairs: Repair[]; again?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [text, setText] = useState('');
  const many = repairs.length > 1;
  const mark = () => {
    repairs.filter((r) => r.status === 'new').forEach((r) => updateRepair(r.id, { status: 'scheduled' }));
    toast(many ? `${repairs.length} jobs marked as passed on` : 'Marked as passed on');
  };
  const copy = async () => {
    const message = repairs.map((r) => messageFor(data, r)).join('\n\n');
    setText(message);
    try {
      await navigator.clipboard.writeText(message);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  if (state === 'idle') {
    return <div className="pass"><button type="button" className={again ? undefined : 'primary'} onClick={() => void copy()}><Copy /> {again ? 'Copy the message again' : many ? `Copy one message with all ${repairs.length}` : 'Copy the message'}</button></div>;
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
        {!many && LINKS && <a className="button" href={`#job-${repairs[0].id}`}>See the worker’s page</a>}
      </div>
      {many && <small>Marks {plural(repairs.length, 'job')} as passed on.</small>}
    </div>
  );
}
