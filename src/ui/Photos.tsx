import { useId, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { newId } from '@/data/store';
import type { Photo } from '@/data/types';
import { showDay, today } from '@/lib/dates';
import { Dialog } from './bits';
import { useWords } from './words';
import { t } from '@/lib/language';

const LONGEST_SIDE = 1100;
/** The small print on a long receipt has to stay readable. */
const RECEIPT_SIDE = 2000;

/** Phone photos are several megabytes. This keeps them clear enough to judge a repair, at about 150 KB. */
async function shrink(file: File, longest: number): Promise<string> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.75);
}

export function PhotoInput({ photos, onChange, onBusy, after = false, receipt = false, label = t('Add photos'), more = t('Add more photos') }: { photos: Photo[]; onChange: (p: Photo[]) => unknown; onBusy?: (busy: boolean) => void; after?: boolean; receipt?: boolean; label?: string; more?: string }) {
  const id = useId();
  const w = useWords();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    onBusy?.(true);
    const added: Photo[] = [];
    let bad = false;
    for (const f of files) {
      try {
        added.push({ id: newId(), url: await shrink(f, receipt ? RECEIPT_SIDE : LONGEST_SIDE), on: today(), after, ...(receipt && { receipt }) });
      } catch {
        bad = true;
      }
    }
    setFailed(bad);
    if (added.length) await onChange([...photos, ...added]);
    setBusy(false);
    onBusy?.(false);
  };
  return (
    <div className="photo-input">
      {photos.length > 0 && (
        <div className="photos">
          {photos.map((p, i) => (
            <span key={p.id}>
              <img src={p.url} alt={`${w.photo} ${i + 1}`} />
              <button type="button" className="icon" aria-label={`${w.remove} ${i + 1}`} onClick={() => onChange(photos.filter((x) => x.id !== p.id))}><X /></button>
            </span>
          ))}
        </div>
      )}
      <label className="button" htmlFor={id}><Camera /> {busy ? w.adding : photos.length ? more : label}</label>
      <input id={id} className="hidden" type="file" accept="image/*" multiple disabled={busy}
        onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {failed && <small role="alert" className="bad">{w.badPhoto}</small>}
    </div>
  );
}

export function Photos({ photos }: { photos: Photo[] }) {
  const [open, setOpen] = useState<Photo | null>(null);
  const w = useWords();
  if (!photos.length) return null;
  const name = (p: Photo) => (p.receipt ? w.receipt : p.after ? w.after : w.before);
  return (
    <div className="photos">
      {photos.map((p) => (
        <button key={p.id} type="button" onClick={() => setOpen(p)} aria-label={`${w.photo}, ${name(p)}, ${showDay(p.on, true, w.language)}. ${w.larger}`}>
          <img src={p.url} alt="" /><small>{name(p)}, {showDay(p.on, false, w.language)}</small>
        </button>
      ))}
      {open && <Dialog title={`${name(open)}, ${showDay(open.on, true, w.language)}`} onClose={() => setOpen(null)}><img className="full" src={open.url} alt={`${w.photo}, ${name(open)}`} /></Dialog>}
    </div>
  );
}
