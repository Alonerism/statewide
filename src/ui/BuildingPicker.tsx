import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Data, Repair } from '@/data/types';
import { t } from '@/lib/language';
import { addressLine, byName, codeName } from '@/lib/logic';
import { BuildingName } from './BuildingName';

/** Buildings by code, each with its open repairs on the right, or `closed` when that is what the page shows. Typing a code, such as 630, jumps to it. */
export function BuildingPicker({ data, value, closed, onPick }: { data: Data; value: string; closed?: Repair[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const waiting = (id?: string) => (closed ?? data.repairs.filter((r) => r.status !== 'done')).filter((r) => !id || r.buildingId === id).length;
  const now = data.buildings.find((b) => b.id === value);
  const rows = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[role=option]') ?? [])];
  useEffect(() => {
    if (!open) return;
    (rows().find((el) => el.getAttribute('aria-selected') === 'true') ?? rows()[0])?.focus();
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, [open]);
  const close = () => { setOpen(false); box.current?.querySelector('button')?.focus(); };
  const pick = (id: string) => { onPick(id); close(); };
  const count = (n: number) => <span className={`open-count ${n ? '' : 'none'}`}>{closed ? t('{n} closed', { n }) : n ? t('{n} open', { n }) : t('none open')}</span>;
  return (
    <div className="building-picker" ref={box} onKeyDown={(e) => {
      if (!open) return;
      const all = rows();
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') { e.stopPropagation(); return close(); }
      if (e.key === 'Tab') return setOpen(false);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        return all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
      }
      if (e.key.length !== 1 || e.key === ' ') return;
      typed.current = { text: Date.now() - typed.current.at < 900 ? typed.current.text + e.key.toLowerCase() : e.key.toLowerCase(), at: Date.now() };
      all.find((el) => [el.dataset.code, el.dataset.name].some((x) => x?.toLowerCase().startsWith(typed.current.text)))?.focus();
    }}>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={t('Building: {name}', { name: now ? codeName(now) : t('All buildings') })} onClick={() => setOpen(!open)}>
        <span>{now ? <BuildingName building={now} /> : t('All buildings')}</span>{count(waiting(now?.id))}<ChevronDown aria-hidden />
      </button>
      {open && (
        <div className="building-menu" role="listbox" aria-label={t('Building')}>
          <button type="button" role="option" aria-selected={!value} onClick={() => pick('')}><span className="place"><b>{t('All buildings')}</b></span>{count(waiting())}</button>
          {[...data.buildings].sort(byName).map((b) => (
            <button type="button" role="option" key={b.id} data-code={b.code} data-name={b.name} aria-selected={b.id === value} onClick={() => pick(b.id)}>
              <span className="place"><BuildingName building={b} />{addressLine(b) && <small>{addressLine(b)}</small>}</span>
              {count(waiting(b.id))}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
