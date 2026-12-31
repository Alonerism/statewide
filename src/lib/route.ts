import { useSyncExternalStore } from 'react';

const read = () => {
  try {
    return decodeURIComponent(location.hash.slice(1)) || 'home';
  } catch {
    return 'home';
  }
};

/** Changes only with a real move, so the address bar can hold another address for a moment, such as the one for the home screen. */
let current = read();
addEventListener('hashchange', () => { current = read(); });

export function useRoute(): string {
  return useSyncExternalStore((l) => {
    addEventListener('hashchange', l);
    return () => removeEventListener('hashchange', l);
  }, () => current);
}

export const go = (route: string) => {
  location.hash = route;
};
