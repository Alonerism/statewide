import { useSyncExternalStore } from 'react';
import { dismissError, useSaveProblem, useSession } from '@/data/store';

let message = { text: '', undo: undefined as (() => void) | undefined };
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const show = (text: string, undo?: () => void) => {
  message = { text, undo };
  listeners.forEach((l) => l());
};

/** Says in a few words that something was saved, then goes away. With undo it stays longer, so there is time to press it. */
export function toast(text: string, undo?: () => void) {
  clearTimeout(timer);
  show(text, undo);
  timer = setTimeout(() => show(''), undo ? 10_000 : 5000);
}

export function Toasts() {
  // Set by a page that is in Spanish. This sits outside of it.
  const es = document.documentElement.lang === 'es';
  const { text, undo } = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => message);
  const { error, offline, status } = useSession();
  const problem = useSaveProblem();
  return (
    <>
      <div className="toast" role="status">{offline && status === 'ready' ? <p>{es ? 'Sin conexión. Sus cambios se enviarán cuando regrese.' : 'No connection. Your changes will be sent when it is back.'}</p> : !problem && !error && text && <p>{text}{undo && <button onClick={() => { undo(); toast(es ? 'Deshecho' : 'Undone'); }}>{es ? 'Deshacer' : 'Undo'}</button>}</p>}</div>
      <div className="toast" role="alert">{error ? <p className="wrong">{error} <button onClick={dismissError}>OK</button></p> : problem && <p className="wrong">{problem}</p>}</div>
    </>
  );
}
