import { useState } from 'react';
import { Plus, TriangleAlert, X } from 'lucide-react';
import { t } from '@/lib/language';
import type { Caveat } from '@/lib/caveats';

/** The special caveats of one policy. The office adds and removes them right here. */
export function Caveats({ list, onSave, onTyping }: { list: string[]; onSave: (next: string[]) => void; onTyping: (typing: boolean) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const write = (next: string | null) => { setText(next); onTyping(Boolean(next?.trim())); };
  return (
    <section className="caveats">
      <h3>{t('Special caveats')}</h3>
      {!list.length && text === null && <p className="soft">{t('Nothing written down yet. Add what the office should know before counting on this policy.')}</p>}
      {list.length > 0 && (
        <ul>
          {list.map((c, i) => (
            <li key={`${i}${c}`}>
              <TriangleAlert aria-hidden />
              {leaving === i
                ? <span className="sure">{t('Remove this caveat?')} <button type="button" onClick={() => { setLeaving(null); onSave(list.filter((_, n) => n !== i)); }}>{t('Remove')}</button> <button type="button" className="quiet" onClick={() => setLeaving(null)}>{t('Keep#caveat')}</button></span>
                : <><span>{c}</span><button type="button" className="icon" aria-label={t('Remove {name}', { name: c })} onClick={() => setLeaving(i)}><X /></button></>}
            </li>
          ))}
        </ul>
      )}
      {text === null
        ? <button type="button" onClick={() => write('')}><Plus aria-hidden /> {t('Add a caveat')}</button>
        : (
          <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; onSave([...list, text.trim()]); write(null); }}>
            <textarea autoFocus rows={3} maxLength={500} aria-label={t('New caveat')} placeholder={t('Such as: no cover for theft once an apartment is empty for 60 days')} value={text} onChange={(e) => write(e.target.value)} />
            <div className="acts"><button className="primary" disabled={!text.trim()}>{t('Save')}</button><button type="button" className="quiet" onClick={() => write(null)}>{t('Cancel')}</button></div>
          </form>
        )}
    </section>
  );
}

/** The same list inside the policy form, with what the document says to pick from. */
export function CaveatRows({ list, found, onChange, onPage }: { list: string[]; found: Caveat[]; onChange: (next: string[]) => void; onPage: (page: number) => void }) {
  const open = found.filter((c) => !list.includes(c.text));
  return (
    <div className="caveat-rows">
      <b>{t('Special caveats')}</b>
      {list.map((c, i) => (
        <div key={i}>
          <textarea rows={3} maxLength={500} aria-label={t('Caveat {n}', { n: i + 1 })} value={c} onChange={(e) => onChange(list.map((x, n) => (n === i ? e.target.value : x)))} />
          <button type="button" className="icon" aria-label={t('Remove {name}', { name: c })} onClick={() => onChange(list.filter((_, n) => n !== i))}><X /></button>
        </div>
      ))}
      {open.length > 0 && (
        <div className="caveat-found">
          <p>{t('The document says this. Add what the office should know.')}</p>
          <ul>
            {open.map((c) => (
              <li key={c.text}><span><button type="button" className="quiet" onClick={() => onPage(c.page)}>{t('Page {n}', { n: c.page })}</button> {c.text}</span><button type="button" aria-label={t('Add: {text}', { text: c.text })} onClick={() => onChange([...list, c.text])}><Plus aria-hidden /> {t('Add')}</button></li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={() => onChange([...list, ''])}>{t('Add a caveat')}</button>
    </div>
  );
}
