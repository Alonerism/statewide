import { useEffect, useRef, useState } from 'react';
import { ArrowUp, MessageCircle, X } from 'lucide-react';
import { askClaude } from '@/data/helper';
import { LIVE } from '@/data/store';
import type { Data } from '@/data/types';
import { ask, type Answer, type Draft } from '@/lib/ask';
import { t } from '@/lib/language';
import { byName } from '@/lib/logic';
import { go } from '@/lib/route';
import { RepairForm } from './forms';
import { useLanguage } from './words';
import './helper.css';

interface Turn { id: number; asked: string; answer?: Answer }

/** The page's address is decoded once before it gets here. */
function same(address: string, route: string) {
  try { return decodeURIComponent(address) === route; } catch { return address === route; }
}

/** Lights up a button on the page that was just opened, by the words on it. */
function pointAt(words: string) {
  const all = [...document.querySelectorAll<HTMLElement>('.shell button, .shell a.button')];
  const found = all.find((b) => [words, t(words)].includes(b.textContent?.trim() ?? ''));
  if (!found) return;
  found.scrollIntoView({ block: 'center' });
  found.classList.add('pointed');
  setTimeout(() => found.classList.remove('pointed'), 6000);
}

/**
 * The button at the bottom right. Type what you want, and it opens the page. What StateWide can work out by itself it does
 * at once. Everything else goes to Claude, when the server has a key. It never saves or changes anything by itself.
 */
export function Helper({ data, route }: { data: Data; route: string }) {
  const [language] = useLanguage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const next = useRef(1);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        setOpen(true);
        field.current?.focus();
      }
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, []);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [turns, open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  const follow = (a: Answer) => {
    if (a.go) go(a.go);
    if (a.point) setTimeout(() => pointAt(a.point!), 150);
    if (a.draft) setDraft(a.draft);
  };

  const send = async (asked: string) => {
    if (!asked.trim() || busy) return;
    const id = next.current++;
    const before = turns.filter((x) => x.answer?.say).slice(-3).map((x) => ({ asked: x.asked, said: x.answer!.say }));
    setText('');
    setTurns((all) => [...all.slice(-19), { id, asked: asked.trim() }]);
    const own = ask(data, asked, undefined, LIVE);
    let answer: Answer = own;
    if (!own.found || own.left.length) {
      setBusy(true);
      const claude = await askClaude(asked.trim(), before, language, route);
      setBusy(false);
      if (typeof claude === 'object') answer = claude;
      else {
        const why = claude === 'busy' ? t('Claude can’t answer right now.') : LIVE ? t('Claude isn’t connected yet, so I only know simple requests.') : t('In this preview Claude isn’t connected, so I only know simple requests.');
        answer = own.found ? { ...own, say: `${own.say} ${t('I didn’t understand: {words}.', { words: own.left.join(', ') })}` } : { say: own.say || `${why} ${t('Try a building, an apartment, a worker or a problem.')}` };
      }
    }
    setTurns((all) => all.map((x) => (x.id === id ? { ...x, answer } : x)));
    follow(answer);
    field.current?.focus();
  };

  const first = [...data.buildings].sort(byName)[0]?.name;
  const examples = [first && t('Leaks at {building} this year', { building: first }), t('Which building has the most repairs?'), t('Urgent repairs'), t('Which policies end soon?'), t('How do I add a worker?')].filter((x) => x !== undefined && x !== '');

  return (
    <>
      <button ref={button} type="button" className="ask-button" hidden={open} aria-haspopup="dialog" onClick={() => setOpen(true)}><MessageCircle aria-hidden /> <span>{t('Ask Claude')}</span></button>
      {open && (
        <section className="helper" role="dialog" aria-label={t('Ask Claude')} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
          <header>
            <h2>{t('Ask Claude')}</h2>
            <button type="button" className="icon" aria-label={t('Close')} onClick={close}><X /></button>
          </header>
          {/* Only the last answer while a button is lit up, so the panel stays small and doesn't cover it. */}
          <div className="log" ref={log} aria-live="polite">
            {!turns.length && (
              <>
                <p>{t('Say what you want to see, and I’ll open it.')}</p>
                <div className="examples">{examples.map((x) => <button key={x} type="button" onClick={() => void send(x)}>{x}</button>)}</div>
              </>
            )}
            {(turns.at(-1)?.answer?.point ? turns.slice(-1) : turns).map((x) => (
              <div className="turn" key={x.id}>
                <p className="asked">{x.asked}</p>
                {x.answer ? (
                  <>
                    {x.answer.say && <p>{x.answer.say}</p>}
                    {x.answer.choices && <div className="examples">{x.answer.choices.map((c) => <button key={c.go} type="button" onClick={() => go(c.go)}>{c.text}</button>)}</div>}
                    {x.answer.go && !same(x.answer.go, route) && <a href={`#${x.answer.go}`}>{t('Open it again')}</a>}
                  </>
                ) : <p className="waiting">{t('Looking…')}</p>}
              </div>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <input ref={field} aria-label={t('What do you want to see?')} placeholder={t('What do you want to see?')} autoComplete="off" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="primary icon" aria-label={t('Ask')} disabled={busy || !text.trim()}><ArrowUp /></button>
          </form>
          {!LIVE && <small className="made-up">{t('Preview: StateWide answers simple requests by itself. Claude isn’t connected.')}</small>}
        </section>
      )}
      {draft && <RepairForm data={data} buildingId={draft.buildingId} unitId={draft.unitId} start={draft} onClose={() => setDraft(null)} />}
    </>
  );
}
