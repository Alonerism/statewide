/**
 * Changes that the server doesn't have yet, kept on this device. A phone often drops a page that is in the background,
 * and without this a note or photo that waits for a signal would go with it. IndexedDB, because it can hold photos.
 */
export interface Waiting {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: object;
  /** Whose view it was made in, or empty. */
  as: string;
}

const STORE = 'waiting';
const KEEP_DAYS = 30;

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('statewide', 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => { readonly result: T }): Promise<T> {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(STORE, mode);
      const r = work(tx.objectStore(STORE));
      tx.oncomplete = () => ok(r.result);
      tx.onabort = tx.onerror = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
}

/** One after the other, so an older list never lands on top of a newer one. */
let last: Promise<unknown> = Promise.resolve();

/** Replaces this person's list. Browsers without storage go on without it. */
export function keepWaiting(person: string, list: Waiting[]) {
  last = last
    .then(() => run<unknown>('readwrite', (s) => (list.length ? s.put({ at: Date.now(), list }, person) : s.delete(person))))
    .catch(() => undefined);
}

export async function readWaiting(person: string): Promise<Waiting[]> {
  try {
    const found = await run<{ at: number; list: Waiting[] } | undefined>('readonly', (s) => s.get(person));
    return found && Date.now() - found.at < KEEP_DAYS * 86_400_000 ? found.list : [];
  } catch {
    return [];
  }
}
