import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Data } from '@/data/types';
import { money, showDay } from '@/lib/dates';
import { say, t } from '@/lib/language';
import { codeName, costOf, unitName } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import type { PhotoKind, Shot } from '@/lib/review';
import { Dialog } from './bits';
import './bigPhoto.css';

export const kindNames: Record<PhotoKind, string> = { before: say('Before'), after: say('After'), receipt: say('Receipt') };

/** One picture with its story, and the other pictures of the same job under it. */
export function BigPhoto({ data, shots, all, at, onAt }: { data: Data; shots: Shot[]; all: Shot[]; at: number; onAt: (at: number | null) => void }) {
  const [other, setOther] = useState<Shot | null>(null);
  const s = other ?? shots[at];
  const order = { before: 0, after: 1, receipt: 2 };
  const same = all.filter((x) => x.repair.id === s.repair.id).sort((a, b) => order[a.kind] - order[b.kind] || a.photo.on.localeCompare(b.photo.on));
  const move = (to: number) => { setOther(null); onAt(to); };
  const cost = costOf(s.repair);
  return (
    <Dialog title={titleShown(s.repair.title)} onClose={() => onAt(null)}>
      <div className="big-photo" onKeyDown={(e) => { if (e.key === 'ArrowLeft' && at > 0) move(at - 1); if (e.key === 'ArrowRight' && at < shots.length - 1) move(at + 1); }}>
        <img className="full" src={s.photo.url} alt={`${t(kindNames[s.kind])}, ${showDay(s.photo.on)}`} />
        <div className="turn">
          <button className="icon" aria-label={t('Previous photo')} disabled={at === 0} onClick={() => move(at - 1)}><ChevronLeft /></button>
          <span aria-live="polite"><b>{t(kindNames[s.kind])}</b>, {showDay(s.photo.on)}</span>
          <button className="icon" aria-label={t('Next photo')} disabled={at === shots.length - 1} onClick={() => move(at + 1)}><ChevronRight /></button>
        </div>
        {same.length > 1 && (
          <div className="strip" role="group" aria-label={t('Photos of the same repair')}>
            {same.map((x) => <button key={x.photo.id} aria-pressed={x.photo.id === s.photo.id} onClick={() => setOther(x)}><img src={x.photo.url} alt="" /><small>{t(kindNames[x.kind])}</small></button>)}
          </div>
        )}
        <p>{codeName(s.building)}, {unitName(data, s.repair.unitId)}{s.worker && `. ${t('Worker')}: ${s.worker}`}{cost !== null && `. ${t('Material')}: ${money(cost)}`}.</p>
        {s.repair.workDone && <p className="facts">{s.repair.workDone}</p>}
        <a className="button" href={`#repair-${s.repair.id}`}>{t('Open this repair')}</a>
      </div>
    </Dialog>
  );
}
