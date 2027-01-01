import { useState } from 'react';
import { ArrowRight, Images } from 'lucide-react';
import type { Data, Unit } from '@/data/types';
import { monthName, plural, showDay, yearOf } from '@/lib/dates';
import { say, t } from '@/lib/language';
import { titleShown } from '@/lib/problems';
import { allShots, reviewAddress, type PhotoKind, type Shot } from '@/lib/review';
import { BigPhoto, kindNames } from './BigPhoto';
import { Dialog } from './bits';
import './pictures.css';

const COVER = 4;
const kinds: [PhotoKind | '', string][] = [['', say('All#photos')], ['before', say('Before')], ['after', say('After')], ['receipt', say('Receipts')]];

/** Every picture of an apartment in one box, by year or by month. */
function PicturesDialog({ data, unit, shots, onClose }: { data: Data; unit: Unit; shots: Shot[]; onClose: () => void }) {
  const [kind, setKind] = useState<PhotoKind | ''>('');
  const [monthly, setMonthly] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = shots.filter((s) => !kind || s.kind === kind);
  const when = (s: Shot) => (monthly ? s.photo.on.slice(0, 7) : yearOf(s.photo.on));
  return (
    <Dialog wide title={t('Pictures of apartment {unit}', { unit: unit.label })} onClose={onClose}>
      <div className="pictures-bar">
        <div className="ranges" role="group" aria-label={t('Which photos')}>
          {kinds.map(([id, label]) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{t(label)} {id ? shots.filter((s) => s.kind === id).length : shots.length}</button>)}
        </div>
        <div className="ranges" role="group" aria-label={t('Order')}>
          <button type="button" aria-pressed={!monthly} onClick={() => setMonthly(false)}>{t('By year')}</button>
          <button type="button" aria-pressed={monthly} onClick={() => setMonthly(true)}>{t('By month')}</button>
        </div>
      </div>
      {!shown.length && <p className="empty">{kind === 'receipt' ? t('No receipts match this.') : t('No photos match this.')}</p>}
      {[...new Set(shown.map(when))].map((group) => (
        <section className="pictures-group" key={group}>
          <h3>{monthly ? monthName(group) : group}</h3>
          <ul className="photo-wall">
            {shown.map((s, i) => when(s) === group && (
              <li key={s.photo.id}>
                <button type="button" title={titleShown(s.repair.title)} onClick={() => setOpen(i)}>
                  <span className="shot"><img src={s.photo.url} alt="" loading="lazy" /><span className={`tag kind-${s.kind}`}>{t(kindNames[s.kind])}</span></span>
                  <b>{titleShown(s.repair.title)}</b>
                  <small>{showDay(s.photo.on, false)}{s.worker && `, ${s.worker}`}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="pictures-more"><a className="button quiet" href={`#${reviewAddress({ tab: 'photos', building: unit.buildingId, unit: unit.id })}`}>{t('Download them on the Review page')} <ArrowRight /></a></p>
      {open !== null && shown[open] && <BigPhoto data={data} shots={shown} all={shots} at={open} onAt={setOpen} />}
    </Dialog>
  );
}

/** The latest pictures of an apartment as a small cover that opens all of them. */
export function Pictures({ data, unit }: { data: Data; unit: Unit }) {
  const [open, setOpen] = useState(false);
  const shots = allShots(data).filter((s) => s.repair.unitId === unit.id);
  if (!shots.length) return <section className="pictures"><h3>{t('Pictures')}</h3><p>{t('No pictures yet. Those sent with a repair show up here.')}</p></section>;
  return (
    <section className="pictures">
      <button type="button" onClick={() => setOpen(true)}>
        <span className={`cover of-${Math.min(COVER, shots.length)}`} aria-hidden>{shots.slice(0, COVER).map((s) => <img key={s.photo.id} src={s.photo.url} alt="" />)}</span>
        <span className="pictures-name"><Images aria-hidden /><span><b>{t('All pictures')}</b><small>{plural(shots.length, 'photo')}</small></span></span>
      </button>
      {open && <PicturesDialog data={data} unit={unit} shots={shots} onClose={() => setOpen(false)} />}
    </section>
  );
}
