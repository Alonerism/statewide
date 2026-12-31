import { toLines, type Paper, type Piece } from './paper';

export type PdfProblem = 'locked' | 'broken';
export class UnreadablePdf extends Error {
  constructor(public problem: PdfProblem) { super(problem); }
}

/** Loaded only when a document is opened. It runs without a worker of its own, which works in a single file too. */
async function load() {
  const [pdf, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs')]);
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  return pdf;
}

export async function openPdf(bytes: Uint8Array) {
  const pdf = await load();
  try {
    // It takes over the bytes it gets, so it gets its own copy.
    return await pdf.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  } catch (e) {
    throw new UnreadablePdf((e as Error).name === 'PasswordException' ? 'locked' : 'broken');
  }
}

/** Policies run to hundreds of pages, and the first ones hold what the office needs. */
const MOST_PAGES = 150;

export async function readPdf(bytes: Uint8Array): Promise<Paper> {
  const doc = await openPdf(bytes);
  const pdf = await load();
  const paper: Paper = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MOST_PAGES); n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const pieces: Piece[] = [];
      for (const i of (await page.getTextContent()).items) {
        if (!('str' in i)) continue;
        const at = pdf.Util.transform(view.transform, i.transform) as number[];
        pieces.push({ text: i.str, x: at[4], y: at[5], width: i.width, height: Math.hypot(at[2], at[3]) });
      }
      // What was typed into the boxes of a form is kept apart from the text of the page.
      for (const a of await page.getAnnotations()) {
        const typed = Array.isArray(a.fieldValue) ? a.fieldValue.join(' ') : a.fieldValue;
        if (a.fieldType !== 'Tx' || typeof typed !== 'string' || !typed.trim()) continue;
        const place = (x: number, y: number) => { const [p, q, r, s, tx, ty] = view.transform as number[]; return [p * x + r * y + tx, q * x + s * y + ty]; };
        const [[x1, y1], [x2, y2]] = [place(a.rect[0], a.rect[1]), place(a.rect[2], a.rect[3])];
        const height = 9;
        typed.split(/[\r\n]+/).forEach((text, k) => pieces.push({ text, x: Math.min(x1, x2), y: a.multiLine ? Math.min(y1, y2) + height * (1 + k * 1.2) : Math.max(y1, y2) - 2, width: Math.min(Math.abs(x2 - x1), text.length * height * 0.5), height }));
      }
      paper.push(...toLines(pieces, n));
    }
  } finally {
    void doc.loadingTask.destroy();
  }
  return paper;
}
