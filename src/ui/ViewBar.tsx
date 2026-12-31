import { useEffect, useRef, type ReactNode } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { t } from '@/lib/language';

export interface View {
  id: string;
  /** What these people do, such as "Managers". People with the same one share a button. */
  does: string;
  name: string;
}

/** Moves between everybody's views. In the sample for anyone, and in the real program only for the owner's account. */
export function ViewBar({ views, at, onPick, children }: { views: View[]; at: string; onPick: (id: string) => void; children?: ReactNode }) {
  const now = views.find((v) => v.id === at);
  const kinds = [...new Set(views.map((v) => v.does))];
  const same = views.filter((v) => v.does === now?.does);
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the bar is wider than the screen.
  useEffect(() => {
    const on = bar.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on && bar.current) bar.current.scrollLeft = on.offsetLeft - 40;
  }, [now?.does]);
  return (
    <div className="viewbar" ref={bar}>
      <nav aria-label={t('Switch view')}>
        <span>{t('See it as')}</span>
        {kinds.map((does) => <button key={does} type="button" aria-pressed={does === now?.does} onClick={() => { if (does !== now?.does) onPick(views.find((v) => v.does === does)!.id); }}>{does === 'Office' ? <Monitor aria-hidden /> : <Smartphone aria-hidden />}{t(does)}</button>)}
      </nav>
      {same.length > 1 && (
        <select aria-label={t('Which one')} value={at} onChange={(e) => onPick(e.target.value)}>
          {same.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      )}
      {children}
    </div>
  );
}
