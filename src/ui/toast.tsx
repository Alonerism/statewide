import { useSyncExternalStore } from 'react';
import { useSaveProblem } from '@/data/store';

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
  const problem = useSaveProblem();
  return (
    <>
      <div className="toast" role="status">{!problem && text && <p>{text}</p>}</div>
      <div className="toast" role="alert">{problem && <p className="wrong">{problem}</p>}</div>
    </>
  );
}
