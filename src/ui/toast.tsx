import { useSyncExternalStore } from 'react';
import { dismissError, useSaveProblem, useSession } from '@/data/store';

let message = '';
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const show = (text: string) => {
  message = text;
  listeners.forEach((l) => l());
};

/** Says in a few words that something was saved, then goes away. */
export function toast(text: string) {
  clearTimeout(timer);
  show(text);
  timer = setTimeout(() => show(''), 5000);
}

export function Toasts() {
  const text = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => message);
  const { error, offline, status } = useSession();
  const problem = useSaveProblem();
  return (
    <>
      <div className="toast" role="status">{offline && status === 'ready' ? <p>No connection. Your changes will be sent when it is back.</p> : !problem && !error && text && <p>{text}</p>}</div>
      <div className="toast" role="alert">{error ? <p className="wrong">{error} <button onClick={dismissError}>OK</button></p> : problem && <p className="wrong">{problem}</p>}</div>
    </>
  );
}
