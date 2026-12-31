import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { LIVE, createHomeLink, useSession } from '@/data/store';
import { Dialog } from './bits';

const saved = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/**
 * Puts StateWide on the home screen. On an iPhone the icon doesn't share the browser's sign-in, so the address that gets
 * saved holds a link of its own, which works for the first phone that opens it.
 */
export function KeepOnPhone() {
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
      <button className="quiet" onClick={() => void start()}><Smartphone /> Put StateWide on my home screen</button>
      {wrong && <p role="alert" className="bad">{wrong}</p>}
      {open && (
        <Dialog title="Put it on your home screen" onClose={close}>
          <ol>
            {iPhone ? <><li>Tap the Share button of your browser.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></> : <><li>Open the menu of your browser, usually three dots.</li><li>Choose <b>Add to Home screen</b>.</li></>}
            <li>Open the new icon within an hour. If it asks, tap <b>Open on this phone</b>.</li>
          </ol>
          <button className="primary" onClick={close}>Done</button>
        </Dialog>
      )}
    </>
  );
}
