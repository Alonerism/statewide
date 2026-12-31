import { request, toBlob } from './sync';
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
  worker: string;
  workDone: string;
  /** What the materials cost. */
  cost: number | null;
  hours: number | null;
  finishedOn: Day | null;
  photos: Photo[];
}

export interface JobReport {
  workDone: string;
  cost: number | null;
  hours: number | null;
  worker: string;
  on: Day;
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
    /** Photos go first, so the office never sees a report without them. Sending again after a lost connection adds nothing twice. */
    async report(report: JobReport, added: Photo[]): Promise<Job> {
      for (const p of added) {
        await request('PUT', `/job/photos/${p.id}?on=${p.on}&after=${p.after ? 1 : 0}`, toBlob(p.url), headers);
        pictures.set(p.id, p.url);
      }
      return read(await request('POST', '/job/report', report, headers));
    },
  };
}
