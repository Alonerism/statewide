import { useEffect, useRef, useState } from 'react';
import { BellRing, Siren } from 'lucide-react';
import { LIVE, markSeen } from '@/data/store';
import type { Data } from '@/data/types';
import { relative } from '@/lib/dates';
import { titleShown } from '@/lib/problems';
import { codeName, unitName, waitingUrgent } from '@/lib/logic';
import { t } from '@/lib/language';

const AGAIN_MS = 120_000;
/** Enough to be heard after lunch, and not all night in an empty office. */
const TIMES = 10;

/** Two short tones. Browsers stay silent until the person has clicked something on the page. */
function chime() {
  try {
    const audio = new AudioContext();
    [0, 0.25].forEach((at, i) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = i ? 880 : 660;
      volume.gain.setValueAtTime(0.2, audio.currentTime + at);
      volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.4);
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + at);
      tone.stop(audio.currentTime + at + 0.45);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch {
    // No sound here. The banner is still there.
  }
}

const canNotify = LIVE && 'Notification' in window;

/** A message can wait on a screen that nobody looks at, so an urgent request stays on top of every page until someone takes it. */
export function UrgentNow({ data }: { data: Data }) {
  const waiting = waitingUrgent(data);
  const first = waiting[0];
  const place = first && `${codeName(data.buildings.find((b) => b.id === first.buildingId))}, ${unitName(data, first.unitId)}`;
  const ids = waiting.map((r) => r.id).join();
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    const now = ids ? ids.split(',') : [];
    const fresh = known.current ? now.filter((id) => !known.current!.has(id)) : [];
    known.current = new Set([...(known.current ?? []), ...now]);
    if (!now.length) return;
    if (fresh.length) {
      chime();
      if (canNotify && Notification.permission === 'granted') {
        const note = new Notification(t('Urgent: {title}', { title: titleShown(first.title) }), { body: place, tag: fresh[0], requireInteraction: true });
        note.onclick = () => { window.focus(); location.hash = `repair-${fresh[0]}`; note.close(); };
      }
    }
    const before = document.title;
    document.title = `(${now.length}) ${t('Urgent request')}`;
    let left = LIVE ? TIMES : 0;
    const again = setInterval(() => { if (left-- > 0) chime(); }, AGAIN_MS);
    return () => { document.title = before; clearInterval(again); };
    // Only a change in which requests wait matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  if (!first) return null;
  return (
    <aside className="urgent-now" role="alert">
      <Siren aria-hidden />
      <a href={`#repair-${first.id}`}><b>{t('Urgent: {title}', { title: titleShown(first.title) })}</b><small>{place}. {t('Sent {when} by {name}', { when: relative(first.reportedOn), name: t(first.reportedBy) })}{waiting.length > 1 && `. ${t('{n} more waiting', { n: waiting.length - 1 })}`}</small></a>
      <button onClick={() => { markSeen(first.id); location.hash = `repair-${first.id}`; }}>{t('I’m on it')}</button>
    </aside>
  );
}

/** Asked once for each computer, on the home page and not in the middle of an emergency. */
export function NotifyMe() {
  const [state, setState] = useState(canNotify ? Notification.permission : 'denied');
  if (state !== 'default') return null;
  return <p className="notify"><button className="quiet" onClick={() => void Notification.requestPermission().then(setState)}><BellRing /> {t('Show urgent requests on this computer, even over other windows')}</button></p>;
}
