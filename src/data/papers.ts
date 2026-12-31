import type { PolicyFile } from './types';
import { LIVE, toBlob } from './sync';

/** Where the sample keeps policy papers. The browser's small store, which holds everything else, has no room for them. */
const KEPT = 'kept:';
const STORE = 'papers';
/** Also here, so a paper opens at once, and in browsers that block storage. */
const open = new Map<string, Blob>();

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open('statewide-papers', 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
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

/** Gives the address to save with the policy. */
export function keepPaper(f: PolicyFile): string {
  const url = `${KEPT}${f.id}`;
  const paper = toBlob(f.url);
  open.set(url, paper);
  run('readwrite', (s) => s.put(paper, url)).catch(() => undefined);
  return url;
}

/** The paper itself, wherever it is kept. */
export async function openPaper(f: PolicyFile): Promise<Blob> {
  if (f.url.startsWith('data:')) return toBlob(f.url);
  if (!LIVE) {
    const kept = open.get(f.url) ?? (await run<Blob | undefined>('readonly', (s) => s.get(f.url)));
    if (!kept) throw new Error('The paper is not in this browser.');
    return kept;
  }
  const res = await fetch(f.url);
  if (!res.ok) throw new Error('The paper can not be opened.');
  return res.blob();
}
