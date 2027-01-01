import { LIVE } from './sync';

/**
 * The page in preview/phones.html shows the made-up version three times, as the phones of a manager, the dispatcher and a
 * worker. It names each frame after the viewer. The page holds the data, so a change on one phone shows on the others.
 */
export const phone = !LIVE && window.parent !== window && window.name.startsWith('phone-') ? window.name.slice(6) : '';

export const tellPage = (message: object) => window.parent.postMessage(message, '*');

export function listenToPage(hear: (message: Record<string, unknown>) => void) {
  addEventListener('message', (e) => { if (e.source === window.parent && e.data && typeof e.data === 'object') hear(e.data); });
  // There is no real phone to text or call from, so the page shows what would happen.
  addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="sms:"], a[href^="mailto:"], a[href^="tel:"]');
    if (!link) return;
    e.preventDefault();
    const [to, rest = ''] = link.getAttribute('href')!.split('?');
    const body = /body=([^&]*)/.exec(rest)?.[1];
    tellPage({ kind: 'send', to: to.replace(/^\w+:/, ''), how: to.split(':')[0], text: body ? decodeURIComponent(body) : '' });
  }, true);
}
