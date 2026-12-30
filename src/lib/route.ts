import { useSyncExternalStore } from 'react';

const read = () => {
  try {
    return decodeURIComponent(location.hash.slice(1)) || 'home';
  } catch {
    return 'home';
  }
};

export function useRoute(): string {
  return useSyncExternalStore((l) => {
    addEventListener('hashchange', l);
    return () => removeEventListener('hashchange', l);
  }, read);
}

export const go = (route: string) => {
  location.hash = route;
};
