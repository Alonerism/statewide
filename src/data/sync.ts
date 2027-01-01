import { heard, showIn, t, type Language } from '@/lib/language';
import { keepWaiting, readWaiting } from './outbox';
import { newId } from './ids';
import type { Data, ImportColumns, ImportFile, ImportReview, SendingPage, SendKey, User } from './types';

/** The production build talks to the server. `npm run dev` and the preview build use the sample instead. */
export const LIVE = import.meta.env.MODE === 'production' || import.meta.env.MODE === 'server';

const RETRY_MS = 5_000;
const TYPING_MS = 500;
const REFRESH_MS = 60_000;
/** On a weak signal a request can hang for minutes. After this it is sent again, which never saves anything twice. */
const PATIENCE_MS = 45_000;
const PATIENCE_FILE_MS = 150_000;
/** For a server that answers with an error of its own. */
const TRIES = 5;

export interface Session {
  /** 'loading' until the first answer, 'ready' once `useData` holds this person's data. */
  status: 'loading' | 'signed-out' | 'ready';
  me: User | null;
  /** Who is really signed in, while the owner looks at StateWide as `me`. Changes are saved under this name. */
  viewedBy: { id: string; name: string } | null;
  /** Everyone who can sign in, and people who no longer can. Empty for managers. */
  users: User[];
  /** Changes are on their way to the server. */
  saving: boolean;
  /** The server can't be reached. Changes wait here and are sent when it is back. */
  offline: boolean;
  /** A change that the server refused, in words to show. It has been undone. */
  error: string;
}

/** Records as the server saved them. */
export type Saved = Partial<Data>;

interface Request {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: object;
}

export class Refused extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}
export class Unreachable extends Error {}

/** Which person's view the owner picked. Kept for this tab, so a reload stays there. */
const VIEW = 'statewide-view';

export async function request(method: string, path: string, body?: object, headers?: Record<string, string>): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'x-statewide': '1', ...(body && !(body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body instanceof Blob ? body : body && JSON.stringify(body),
      signal: AbortSignal.timeout(body instanceof Blob ? PATIENCE_FILE_MS : PATIENCE_MS),
    });
  } catch {
    throw new Unreachable(t('The server can not be reached. Check your connection.'));
  }
  if (res.ok) return res;
  // A proxy answers with these while the app itself is down or restarting.
  if ([502, 503, 504].includes(res.status)) throw new Unreachable(t('StateWide is not answering. Try again in a minute.'));
  const { error } = await res.json().catch(() => ({ error: '' }));
  throw new Refused(error ? heard(error) : t('Something went wrong.'), res.status);
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Decoded by hand, because the page's security rules don't allow fetching a data URL. */
export function toBlob(dataUrl: string): Blob {
  const [head, content] = dataUrl.split(',', 2);
  const type = head.slice(5).split(';')[0];
  const raw = head.endsWith(';base64') ? atob(content) : decodeURIComponent(content);
  return new Blob([Uint8Array.from(raw, (ch) => ch.charCodeAt(0))], { type });
}

/**
 * Keeps the screen and the server in step. The screen changes at once, and changes are sent one at
 * a time in the order they were made. A bad connection only delays them, also when the page is closed meanwhile.
 */
export function startSync(show: (data: Data) => void, merge: (saved: Saved[]) => void, changed: () => void) {
  let session: Session = { status: 'loading', me: null, viewedBy: null, users: [], saving: false, offline: false, error: '' };
  let view = sessionStorage.getItem(VIEW) ?? '';
  const queue: (Request & { as: string; sent?: boolean; tries?: number; form?: boolean; settle?: (saved: boolean) => void })[] = [];
  /** One link for each job while the page is open, however often it is shown. */
  const jobLinks = new Map<string, Promise<string>>();
  /** Kept until the server has answered, so a second press after a lost connection doesn't send a job twice. */
  const sendIds = new Map<string, string>();
  let running = false;
  /** Whose waiting changes were read from this device. Nothing is written there before that, or it would replace them. */
  let restored = '';
  let edits = 0;
  let last = '';
  /** A refresh was asked for while changes were on their way. */
  let owed = false;

  const call = (method: string, path: string, body?: object, as = view) => request(method, path, body, as ? { 'x-view-as': as } : undefined);
  const setView = (id: string) => {
    view = id;
    if (id) sessionStorage.setItem(VIEW, id);
    else sessionStorage.removeItem(VIEW);
  };

  const update = (next: Partial<Session>) => {
    session = { ...session, ...next };
    changed();
  };

  const person = () => (session.viewedBy ?? session.me)?.id ?? '';
  const keep = () => {
    if (restored && restored === person()) keepWaiting(restored, queue.filter((r) => !r.form).map(({ method, path, body, as }) => ({ method, path, body, as })));
  };
  /** Sends what an earlier visit on this device could not. */
  async function restore() {
    const who = person();
    if (!who || restored === who) return;
    restored = who;
    const old = await readWaiting(who);
    if (!old.length || person() !== who) return;
    // In front, because it was made first. A request on its way keeps its place.
    queue.splice(queue[0]?.sent ? 1 : 0, 0, ...old);
    edits++;
    update({ saving: true });
    void run();
  }

  /** Picked before signing in, and kept for whoever signs in then. */
  let chosen: Language | null = null;

  async function refresh(): Promise<void> {
    if (queue.length) {
      owed = true;
      return;
    }
    owed = false;
    const before = edits;
    try {
      const text = await (await call('GET', '/data')).text();
      // Something was changed here meanwhile, so this answer is already old.
      if (edits !== before) return;
      if (text !== last || session.status !== 'ready') {
        const { me, viewedBy, users, data } = JSON.parse(text) as { me: User; viewedBy: Session['viewedBy']; users: User[]; data: Data };
        last = text;
        if (chosen && !viewedBy) {
          const language = chosen;
          chosen = null;
          await call('PUT', '/me/language', { language }).catch(() => undefined);
        } else if (me.language && !viewedBy) showIn(me.language);
        show(data);
        update({ status: 'ready', me, viewedBy, users, offline: false });
        void restore();
      } else if (session.offline) update({ offline: false });
    } catch (e) {
      if (e instanceof Refused && e.status === 401) signedOut();
      else if (e instanceof Unreachable) {
        update({ offline: true });
        if (session.status === 'loading') setTimeout(refresh, RETRY_MS);
      } else if (view) {
        // That person is gone, or this isn't the owner. Back to their own view.
        setView('');
        await refresh();
      } else update({ error: (e as Error).message });
    }
  }

  function signedOut() {
    setView('');
    last = '';
    update({ status: 'signed-out', saving: false });
  }

  async function run() {
    if (running) return;
    running = true;
    const saved: Saved[] = [];
    let refused = '';
    while (queue.length) {
      const next = queue[0];
      // Gives typing a moment to finish, so it is sent once and not letter by letter.
      if (next.method === 'PATCH') await wait(TYPING_MS);
      next.sent = true;
      try {
        const result: Saved = await (await call(next.method, next.path, next.body, next.as)).json();
        saved.push(result);
        queue.shift();
        keep();
        if (next.settle) {
          // On screen before the caller hears of it, so it can go straight to the new record.
          merge([result]);
          next.settle(true);
        }
        if (session.offline) update({ offline: false });
      } catch (e) {
        if (e instanceof Unreachable) {
          update({ offline: true });
          await wait(RETRY_MS);
        } else if (e instanceof Refused && e.status >= 500 && (next.tries = (next.tries ?? 0) + 1) < TRIES) {
          await wait(RETRY_MS);
        } else if (e instanceof Refused && e.status === 401) {
          // Kept, and sent once the same person signs in again.
          running = false;
          return signedOut();
        } else {
          refused ||= (e as Error).message;
          queue.shift();
          keep();
          next.settle?.(false);
        }
      }
    }
    running = false;
    last = '';
    if (refused) {
      update({ saving: false, error: refused });
      await refresh();
    } else {
      merge(saved);
      update({ saving: false });
      if (owed) await refresh();
    }
  }

  /** Once everything is saved, such as the worker that a link is for. */
  async function settled() {
    while (queue.length && session.status === 'ready') await wait(100);
  }

  async function enter(path: string, body: object) {
    const before = session.me?.id;
    await call('POST', path, body);
    const held = queue.splice(0);
    await refresh();
    if (session.me?.id !== before) held.forEach((r) => r.settle?.(false));
    else if (held.length) {
      queue.push(...held);
      update({ saving: true });
      void run();
    }
  }

  void refresh();
  // The office also hears of urgent requests while StateWide is behind another window.
  setInterval(() => {
    if (session.status === 'ready' && (document.visibilityState === 'visible' || session.me?.role === 'office')) void refresh();
  }, REFRESH_MS);
  addEventListener('focus', () => {
    if (session.status === 'ready') void refresh();
  });
  addEventListener('beforeunload', (e) => {
    if (queue.length) e.preventDefault();
  });

  return {
    session: () => session,
    chooseLanguage(language: Language) {
      if (session.status === 'ready') this.send({ method: 'PUT', path: '/me/language', body: { language } });
      else chosen = language;
    },
    send(...requests: Request[]) {
      edits++;
      for (const r of requests) {
        const waiting = queue[queue.length - 1];
        if (r.method === 'PATCH' && waiting?.method === 'PATCH' && waiting.path === r.path && waiting.as === view && !waiting.sent) {
          // What was on screen before the first of them counts.
          const was = { ...(r.body as { was?: object })?.was, ...(waiting.body as { was?: object })?.was };
          waiting.body = { ...waiting.body, ...r.body, was };
        } else queue.push({ ...r, as: view });
      }
      keep();
      update({ saving: true });
      void run();
    },
    /**
     * For one request that must not show as done until it is. True once the server has it, however long that takes, and
     * false if it was refused. `form` means that a form still holds it, so it isn't kept a second time.
     */
    deliver(req: Request, form = false): Promise<boolean> {
      edits++;
      const delivered = new Promise<boolean>((settle) => queue.push({ ...req, as: view, form, settle }));
      keep();
      update({ saving: true });
      void run();
      return delivered;
    },
    dismissError: () => update({ error: '' }),
    signIn: (email: string, password: string) => enter('/session', { email, password }),
    choosePassword: (token: string, password: string) => enter('/password', { token, password }),
    /**
     * A personal link, which belongs to the first device that opens it. Without `open` nothing is used up: 'ready' then asks
     * for a tap, with the name to show, and 'in' means that this device was in already.
     */
    async enterWithLink(token: string, open: boolean): Promise<{ state: 'in' } | { state: 'ready'; name: string }> {
      if (open) await enter('/session/link', { token, open });
      else {
        const answer = await (await call('POST', '/session/link', { token, open })).json();
        if (answer.state === 'ready') return answer;
        await refresh();
      }
      return { state: 'in' };
    },
    /** An address for the icon on this phone's home screen. Put it in the address bar before the page is saved. It lasts an hour until its first use. */
    createHomeLink: async (): Promise<string> => (await (await call('POST', '/session/home-link')).json()).url,
    /** Owner only. Shows StateWide with exactly the rights of this person, or as the owner again with null. */
    async viewAs(userId: string | null) {
      setView(userId && userId !== (session.viewedBy ?? session.me)?.id ? userId : '');
      edits++;
      last = '';
      await refresh();
    },
    async signOut() {
      await call('DELETE', '/session');
      queue.splice(0).forEach((r) => r.settle?.(false));
      session = { ...session, me: null, viewedBy: null, users: [] };
      signedOut();
    },
    async saveUser(user: User) {
      const { id, ...body } = user;
      await call('PUT', `/users/${id}`, body);
      await refresh();
    },
    imports: {
      list: async (): Promise<ImportFile[]> => (await call('GET', '/imports')).json(),
      add: async (file: File): Promise<string> => (await (await call('POST', `/imports?name=${encodeURIComponent(file.name)}`, file)).json()).id,
      open: async (id: string): Promise<ImportReview> => (await call('GET', `/imports/${id}`)).json(),
      setColumns: async (id: string, choice: { headingRow: number; columns: ImportColumns; property: string }): Promise<ImportReview> =>
        (await call('PUT', `/imports/${id}/columns`, choice)).json(),
      async approve(id: string, changes: string[]): Promise<number> {
        const { saved } = await (await call('POST', `/imports/${id}/approve`, { changes })).json();
        edits++;
        await refresh();
        return saved;
      },
      dismiss: async (id: string) => void (await call('DELETE', `/imports/${id}`)),
      keys: async (): Promise<SendKey[]> => (await call('GET', '/send-keys')).json(),
      addKey: async (name: string): Promise<string> => (await (await call('POST', '/send-keys', { name })).json()).secret,
      setAutomatic: async (id: string, automatic: boolean) => void (await call('PUT', `/send-keys/${id}`, { automatic })),
      revokeKey: async (id: string) => void (await call('DELETE', `/send-keys/${id}`)),
    },
    /** A link that opens this person's page on one device. A new one ends the last unopened one, and takes the old device's place once it is opened. */
    async createEntryLink(userId: string): Promise<string> {
      return (await (await call('POST', `/users/${userId}/entry`)).json()).url;
    },
    /** Turns off every link of this person, and signs out their devices. */
    removeEntryLinks: async (userId: string) => void (await call('DELETE', `/users/${userId}/entry`)),
    /** A link that opens this repair for the worker, for 60 days or until the office closes it. */
    createJobLink(repairId: string, worker: string): Promise<string> {
      // Another worker gets a link of their own, and the first one's stops.
      const which = `${repairId} ${worker}`;
      let link = jobLinks.get(which);
      if (!link) {
        link = settled().then(() => call('POST', `/repairs/${repairId}/link`)).then(async (res) => (await res.json()).url as string);
        link.catch(() => jobLinks.delete(which));
        jobLinks.set(which, link);
      }
      return link;
    },
    /** StateWide sends the job by itself. The repair then says in `sent` how that went. */
    async sendJob(repairId: string, by: 'text' | 'email', language: Language) {
      await settled();
      const which = `${repairId} ${by}`;
      const id = sendIds.get(which) ?? newId();
      sendIds.set(which, id);
      try {
        const saved: Saved = await (await call('POST', `/repairs/${repairId}/send`, { id, by, language })).json();
        edits++;
        sendIds.delete(which);
        merge([saved]);
      } catch (e) {
        if (e instanceof Refused) sendIds.delete(which);
        throw e;
      }
    },
    sending: {
      page: async (): Promise<SendingPage> => (await call('GET', '/sending')).json(),
      async connect(channel: 'text' | 'email', account: object): Promise<{ page: SendingPage; choose: { id: string; number: string; name: string }[] | null }> {
        const answer = await (await call('PUT', `/sending/${channel}`, account)).json();
        await refresh();
        return answer;
      },
      async disconnect(channel: 'text' | 'email'): Promise<SendingPage> {
        const { page } = await (await call('DELETE', `/sending/${channel}`)).json();
        await refresh();
        return page;
      },
      test: async (channel: 'text' | 'email', to: string): Promise<SendingPage> => (await (await call('POST', `/sending/${channel}/test`, { id: newId(), to })).json()).page,
    },
    async removeJobLinks(repairId: string) {
      for (const which of jobLinks.keys()) if (which.startsWith(`${repairId} `)) jobLinks.delete(which);
      await call('DELETE', `/repairs/${repairId}/link`);
    },
    async createPasswordLink(userId: string): Promise<string> {
      return (await (await call('POST', `/users/${userId}/link`)).json()).url;
    },
  };
}
