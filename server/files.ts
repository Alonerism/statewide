import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Where photos and policy papers live. Another kind of storage only has to offer these. */
export interface FileStore {
  put(key: string, body: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array<ArrayBuffer> | null>;
  remove(key: string): Promise<void>;
}

export async function folderStore(folder: string): Promise<FileStore> {
  const root = path.resolve(folder);
  await mkdir(root, { recursive: true });
  const at = (key: string) => {
    if (!/^[a-z0-9]+\/[a-z0-9]+\.[a-z]+$/.test(key)) throw new Error('Bad file key');
    return path.join(root, ...key.split('/'));
  };
  return {
    async put(key, body) {
      const file = at(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Written aside first, so a crash never leaves half a file under the real name.
      await writeFile(`${file}.part`, body);
      await rename(`${file}.part`, file);
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(at(key)));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    remove: (key) => rm(at(key), { force: true }),
  };
}

/** Goes by the first bytes, not by what the sender calls the file. */
export function fileType(b: Uint8Array): { type: string; ext: string } | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && text(1, 8) === 'PNG\r\n\x1a\n') return { type: 'image/png', ext: 'png' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (text(0, 5) === '%PDF-') return { type: 'application/pdf', ext: 'pdf' };
  return null;
}
