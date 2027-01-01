import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { LIVE, createHomeLink, useSession } from '@/data/store';
import { Dialog } from './bits';
import { useManagerWords } from './managerWords';

const saved = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/**
 * Puts StateWide on the home screen. On an iPhone the icon doesn't share the browser's sign-in, so the address that gets
 * saved holds a link of its own, which works for the first phone that opens it.
 */
export function KeepOnPhone() {
  const w = useManagerWords();
  const { viewedBy } = useSession();
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState('');
  if (!LIVE || viewedBy || saved()) return null;
  const start = async () => {
    setWrong('');
    try {
      history.replaceState(null, '', new URL(await createHomeLink()).hash);
      setOpen(true);
    } catch (e) {
      setWrong((e as Error).message);
    }
  };
  const close = () => {
    history.replaceState(null, '', '#home');
    setOpen(false);
  };
  const iPhone = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  return (
    <>
      <button className="quiet" onClick={() => void start()}><Smartphone /> {w.toHome}</button>
      {wrong && <p role="alert" className="bad">{wrong}</p>}
      {open && (
        <Dialog title={w.toHomeTitle} onClose={close}>
          <ol>
            {(iPhone ? w.iPhone : w.android).map((step) => <li key={step}>{step}</li>)}
            <li>{w.openIcon}</li>
          </ol>
          <button className="primary" onClick={close}>{w.close}</button>
        </Dialog>
      )}
    </>
  );
}
