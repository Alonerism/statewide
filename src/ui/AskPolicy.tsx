import { useRef, useState } from 'react';
import { ArrowUp, MessageCircle } from 'lucide-react';
import { askClaude } from '@/data/helper';
import { openPaper } from '@/data/papers';
import type { Data, Policy, PolicyFile } from '@/data/types';
import { askPolicy, POLICY_QUESTIONS } from '@/lib/askPolicy';
import { t } from '@/lib/language';
import { codeName } from '@/lib/logic';
import type { Paper } from '@/lib/paper';
import { readPdf } from '@/lib/pdf';
import { passages } from '@/lib/readPolicy';
import { PaperDialog } from './PaperView';
import { useLanguage } from './words';

interface Turn { id: number; asked: string; said?: string; quotes?: { page: number; text: string; file: PolicyFile }[] }
const papers = new Map<string, Promise<Paper>>();
const read = (f: PolicyFile) => {
  if (!papers.has(f.id)) papers.set(f.id, openPaper(f).then(async (b) => (b.type === 'application/pdf' ? readPdf(new Uint8Array(await b.arrayBuffer())) : [])).catch(() => []));
  return papers.get(f.id)!;
};

/** Ask Claude, for one policy. Saved details answer first, then the words of its document, and Claude only when the server has a key. */
export function AskPolicy({ data, policy: p }: { data: Data; policy: Policy }) {
  const [language] = useLanguage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [paper, setPaper] = useState<{ file: PolicyFile; page: number } | null>(null);
  const next = useRef(1);

  const send = async (asked: string) => {
    if (!asked.trim() || busy) return;
    const id = next.current++;
    setText('');
    setBusy(true);
    setTurns((all) => [...all.slice(-5), { id, asked: asked.trim() }]);
    let said = askPolicy(data, p, asked) ?? '';
    let quotes: Turn['quotes'] = [];
    if (!said) {
      const building = codeName(data.buildings.find((b) => b.id === p.buildingId));
      const before = turns.filter((x) => x.said).slice(-3).map((x) => ({ asked: x.asked, said: x.said! }));
      const claude = await askClaude(`${asked.trim()} (${building}, ${p.kind}, ${p.company})`.slice(0, 500), before, language, `insurance-policy-${p.id}`);
      if (typeof claude === 'object' && claude.say) said = claude.say;
      else {
        for (const file of p.files) quotes = [...quotes, ...passages(await read(file), asked).map((x) => ({ ...x, file }))];
        quotes = quotes.slice(0, 3);
        said = quotes.length ? t('The saved details don’t say. These lines of the document mention it. What they mean for a case is a question for your agent.')
          : t(p.files.length ? 'I can’t find that in the saved details or the document. Claude isn’t connected yet, so I only know simple questions. Your agent will know.' : 'I can’t find that in the saved details, and no document is on file to look in. Claude isn’t connected yet, so I only know simple questions.');
      }
    }
    setBusy(false);
    setTurns((all) => all.map((x) => (x.id === id ? { ...x, said, quotes } : x)));
  };

  if (!open) return <button type="button" className="ask-policy-open" onClick={() => setOpen(true)}><MessageCircle aria-hidden /> {t('Ask about this policy')}</button>;
  return (
    <section className="ask-policy" aria-label={t('Ask about this policy')}>
      <h3>{t('Ask about this policy')}</h3>
      <div className="ask-policy-log" aria-live="polite">
        {turns.map((x) => (
          <div key={x.id}>
            <p className="ask-policy-mine">{x.asked}</p>
            <p>{x.said ?? t('Looking…')}</p>
            {x.quotes?.map((quote, i) => <button type="button" key={i} className="ask-policy-quote" onClick={() => setPaper(quote)}><b>{t('Page {n}', { n: quote.page })}</b><span>“{quote.text}”</span></button>)}
          </div>
        ))}
      </div>
      {turns.length < 2 && <div className="examples">{POLICY_QUESTIONS.map((x) => <button key={x} type="button" disabled={busy} onClick={() => void send(t(x))}>{t(x)}</button>)}</div>}
      {/* Typing here is not a change to lose, so the dialog must not ask about it. */}
      <form className="inline" onInput={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input autoFocus aria-label={t('Your question')} placeholder={t('Your question')} autoComplete="off" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="primary icon" aria-label={t('Ask')} disabled={busy || !text.trim()}><ArrowUp /></button>
      </form>
      {paper && <PaperDialog file={paper.file} page={paper.page} onClose={() => setPaper(null)} />}
    </section>
  );
}
