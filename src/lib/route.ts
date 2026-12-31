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
/** The pages that led here, the newest last, and how far down each one was. */
const trail = [current];
const depth = new Map<string, number>();
let returned = false;
// The browser would jump before the page is drawn. App.tsx scrolls once it is.
history.scrollRestoration = 'manual';
addEventListener('hashchange', () => {
  depth.set(trail[trail.length - 1], scrollY);
  current = read();
  returned = trail.length > 1 && trail[trail.length - 2] === current;
  if (returned) trail.pop();
  else if (trail[trail.length - 1] !== current) trail.push(current);
  if (trail.length > 100) trail.shift();
});

export function useRoute(): string {
  return useSyncExternalStore((l) => {
    addEventListener('hashchange', l);
    return () => removeEventListener('hashchange', l);
  }, () => current);
}

export const go = (route: string) => {
  location.hash = route;
};

/** The page before this one, or null when StateWide was opened here. */
export const cameFrom = (): string | null => trail[trail.length - 2] ?? null;

/** Where to scroll on arrival: the top, or the old place after going back. */
export const arriveAt = () => (returned && depth.get(current)) || 0;

/** For a link to a route that was read from the address. */
export const linkTo = (route: string) => `#${encodeURIComponent(route)}`;

/** Keeps what is picked on this page in its address, so going back brings it back. Nothing moves and no page is added. */
export function rememberHere(route: string) {
  history.replaceState(history.state, '', linkTo(route));
  trail[trail.length - 1] = route;
}
