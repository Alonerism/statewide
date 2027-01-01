import { today } from '@/lib/dates';
import { newId } from './ids';
import { request, toBlob, Unreachable } from './sync';
import type { Day, Photo, RepairStatus } from './types';

/** One repair as the worker sees it through a link. No tenant details. */
export interface Job {
  number: number;
  title: string;
  details: string;
  urgent: boolean;
  status: RepairStatus;
  building: string;
  address: string;
  /** Empty for the whole building. */
  unit: string;
  scheduledOn: Day | null;
  sentBack: string;
  /** Why it could not be finished yet, in the worker's own words. */
  stuck: string;
  worker: string;
  workDone: string;
  /** What the materials cost. */
  cost: number | null;
  hours: number | null;
  finishedOn: Day | null;
  photos: Photo[];
  /** How many receipts the office already has. The pictures stay in the office. */
  receiptsSent: number;
}

export interface JobReport {
  workDone: string;
  cost: number | null;
  hours: number | null;
  worker: string;
  on: Day;
  /** Where the job stood on this page, so blanks don't wipe what the office wrote down meanwhile. */
  knew?: RepairStatus;
}

/** A weak signal often comes back within seconds. After that the person is told, and what they wrote stays in the form. */
async function persist<T>(send: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await send();
    } catch (e) {
      if (!(e instanceof Unreachable) || tries === 6) throw e;
      await new Promise((ok) => setTimeout(ok, tries * 2000));
    }
  }
}

/** Talks to the server for whoever holds the link. Nothing is kept in the browser. */
export function openJob(token: string) {
  const headers: Record<string, string> = { 'x-job': token };
  /** Photos need the link's secret, so an address alone can't show them. Each is loaded once. */
  const pictures = new Map<string, string>();

  async function read(res: Response): Promise<Job> {
    const job = (await res.json()) as Omit<Job, 'photos'> & { photos: Omit<Photo, 'url'>[] };
    const photos = await Promise.all(job.photos.map(async (p) => {
      let url = pictures.get(p.id);
      if (!url) {
        url = await request('GET', `/job/photos/${p.id}`, undefined, headers).then((r) => r.blob()).then((b) => URL.createObjectURL(b), () => '');
        if (url) pictures.set(p.id, url);
      }
      return { ...p, url };
    }));
    return { ...job, photos: photos.filter((p) => p.url) };
  }

  return {
    load: async () => read(await request('GET', '/job', undefined, headers)),
    /** Can't finish yet, such as when a part is missing. The job stays open. */
    async stuck(reason: string): Promise<Job> {
      const note = newId();
      return read(await persist(() => request('POST', '/job/stuck', { reason, on: today(), note }, headers)));
    },
    /** Photos go first, so the office never sees a report without them. Sending again after a lost connection adds nothing twice. */
    async report(report: JobReport, added: Photo[]): Promise<Job> {
      for (const p of added) {
        await persist(() => request('PUT', `/job/photos/${p.id}?on=${p.on}&after=${p.after ? 1 : 0}&receipt=${p.receipt ? 1 : 0}`, toBlob(p.url), headers));
        pictures.set(p.id, p.url);
      }
      return read(await persist(() => request('POST', '/job/report', report, headers)));
    },
  };
}
