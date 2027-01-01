import { toBlob } from '@/data/sync';
import { money } from './dates';
import { REPAIR_TYPES, typeOf } from './repairTypes';
import type { Shot } from './review';

// Photos leave the program under names that say what they are. A copy in Google Drive can use the same folders and names.

const kinds = { before: 'before', after: 'after', receipt: 'receipt' };
const ENDINGS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

/** Without what Windows, Mac or Drive refuse in a name. */
// eslint-disable-next-line no-control-regex
const plain = (s: string, most = 60) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most).replace(/[. ]+$/, '');

const place = (s: Shot) => (s.repair.unitId ? `Apt ${s.unit?.label ?? 'removed'}` : 'Whole building');

/** Such as "670 Alder Court/Apt 2B/2026-12-28 1018 Leak under sink, after 1.jpg". `n` counts the same kind within a repair. */
export const photoPath = (s: Shot, n: number, type: string) =>
  `${plain([s.building?.code, s.building?.name].filter(Boolean).join(' ')) || 'No building'}/${plain(place(s))}/${s.photo.on} ${s.repair.number} ${plain(s.repair.title)}, ${kinds[s.kind]} ${n}.${ENDINGS[type] ?? 'jpg'}`;

/** A cell that starts like a formula would run in Excel. */
const cell = (v: string | number) => `"${String(v).replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;

/** The list that goes along with the photos. It opens in Excel. */
export function photoList(files: { shot: Shot; path: string }[]): string {
  const rows = files.map(({ shot: s, path }) => [
    s.photo.on, s.building?.code ?? '', s.building?.name ?? '', place(s), s.kind, s.repair.number, s.repair.title, REPAIR_TYPES.find((t) => t.id === typeOf(s.repair))!.label, s.worker,
    s.repair.cost === null ? '' : money(s.repair.cost), path,
  ]);
  return `\ufeff${[['Date', 'Code', 'Building', 'Apartment', 'Photo', 'Repair', 'What was wrong', 'Kind of repair', 'Worker', 'Material for the repair', 'File'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** All pictures in folders by building and apartment, with the list. `missed` is how many could not be fetched. */
export async function zipShots(shots: Shot[], onStep: (done: number) => void): Promise<{ file: Blob; missed: number }> {
  const { strToU8, zipSync } = await import('fflate');
  const files: { shot: Shot; path: string }[] = [];
  const inside: Record<string, Uint8Array> = {};
  const seen = new Map<string, number>();
  for (const [i, shot] of shots.entries()) {
    onStep(i);
    try {
      const blob = shot.photo.url.startsWith('data:') ? toBlob(shot.photo.url) : await fetch(shot.photo.url).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.blob();
      });
      const key = `${shot.repair.id} ${shot.kind}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      const path = photoPath(shot, n, blob.type);
      inside[path] = new Uint8Array(await blob.arrayBuffer());
      files.push({ shot, path });
    } catch {
      // The rest is still worth having. The page says how many are missing.
    }
  }
  if (files.length) inside['List of photos.csv'] = strToU8(photoList(files));
  // Photos are packed already, so packing them again only costs time.
  return { file: new Blob([zipSync(inside, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), missed: shots.length - files.length };
}
