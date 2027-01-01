import type { Answer } from '@/lib/ask';
import type { Language } from '@/lib/language';
import { LIVE, request } from './sync';

export interface Asked { asked: string; said: string }

/** Asks Claude through the server, which holds the key. `off` means it isn't connected, and `busy` that it can't answer now. */
export async function askClaude(asked: string, before: Asked[], language: Language, page: string): Promise<Answer | 'off' | 'busy'> {
  if (!LIVE) return 'off';
  try {
    const got = (await (await request('POST', '/helper', { asked, before, language, page: page.slice(0, 400) }, viewHeader())).json()) as Answer & { off?: boolean; busy?: boolean };
    return got.off ? 'off' : got.busy ? 'busy' : got;
  } catch {
    return 'busy';
  }
}

/** The owner may be looking at StateWide as someone else in the office. */
const viewHeader = () => {
  const as = sessionStorage.getItem('statewide-view');
  return as ? { 'x-view-as': as } : undefined;
};
