import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { LIVE, createJobLink, removeJobLinks, updateRepair } from '@/data/store';
import type { Data, Repair } from '@/data/types';
import { plural, showDay } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { codeName, addressLine, unitName } from '@/lib/logic';
import { toast } from './toast';
import { t } from '@/lib/language';

/** Everything a worker needs in one text. */
export function messageFor(data: Data, r: Repair, link: string): string {
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  return [
    `${r.urgent ? `${t('URGENT')}: ` : ''}${titleShown(r.title)}`,
    [building.name, addressLine(building), unitName(data, r.unitId)].filter(Boolean).join(', '),
    r.details,
    r.sentBack && t('Still wrong: {why}', { why: r.sentBack }),
    r.scheduledOn && t('Visit: {day}', { day: showDay(r.scheduledOn) }),
    unit?.tenant && t('Tenant: {name}', { name: [unit.tenant, unit.phone].filter(Boolean).join(', ') }),
    t('Open this to see the job and report back, with photos if you can (también en español): {link}', { link }),
  ].filter(Boolean).join('\n');
}

/** For the dispatcher, whose own page already has everything. The plain address opens it, so no secret travels in the text. */
function headsUp(data: Data, repairs: Repair[]): string {
  const lines = repairs.map((r) => `- ${r.urgent ? `${t('URGENT')}: ` : ''}${titleShown(r.title)}, ${codeName(data.buildings.find((b) => b.id === r.buildingId))}, ${unitName(data, r.unitId)}`);
  return [t('{jobs} for you in StateWide:', { jobs: plural(repairs.length, 'new job') }), ...lines, t('Pick the worker here: {link}', { link: LIVE ? location.origin : 'https://statewide.example' })].join('\n');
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
    toast(many ? t('{n} jobs marked as sent', { n: sent.length }) : t('Marked as sent'), () => sent.forEach((r) => updateRepair(r.id, { status: 'new' })));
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
    return <div className="pass"><button type="button" className={again ? undefined : 'primary'} onClick={() => void copy()}><Copy /> {again ? t('Copy the message again') : many ? to ? t('Copy one message for {name} with these {n}', { name: to.name, n: repairs.length }) : t('Copy one message with {n} jobs', { n: repairs.length }) : to ? t('Copy the message for {name}', { name: to.name }) : t('Copy the message')}</button>{wrong && <p role="alert" className="bad">{wrong}</p>}</div>;
  }
  return (
    <div className="pass open">
      <p role="status"><b>{state === 'copied' ? (to ? t('Copied. Paste it in a text to {name}.', { name: to.name }) : t('Copied. Paste it in a text.')) : to ? t('Copy this and paste it in a text to {name}.', { name: to.name }) : t('Copy this and paste it in a text.')}</b></p>
      <textarea readOnly rows={many ? 9 : 6} value={text} aria-label={t('Message to send')} onFocus={(e) => e.target.select()} />
      <div className="acts">
        {again ? <button type="button" onClick={() => setState('idle')}>{t('Close')}</button> : (
          <>
            <button type="button" className="primary" onClick={mark}><Check /> {t('I sent it')}</button>
            <button type="button" className="quiet" onClick={() => setState('idle')}>{t('Not yet')}</button>
          </>
        )}
        {!many && !to && <a className="button" href={page} target={LIVE ? '_blank' : undefined} rel="noreferrer">{t('See the worker’s page')}</a>}
        {!many && LIVE && again && <button type="button" className="quiet" onClick={() => void removeJobLinks(copiedJobs[0]).then(() => { setState('idle'); toast(t('All links to this job are off')); }, (e: Error) => setWrong(e.message))}>{t('Turn off the links')}</button>}
      </div>
      {wrong && <p role="alert" className="bad">{wrong}</p>}
      {many && <small>{t('Marks these {jobs} as sent.', { jobs: plural(copiedJobs.length, 'job') })}</small>}
    </div>
  );
}
