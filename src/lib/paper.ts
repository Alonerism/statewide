/** The words of a document, as they stand on its pages. Used to read policies without any AI. */

/** A piece of text and where it stands. Widths and heights are in points, counted from the top left. */
export interface Piece { text: string; x: number; y: number; width: number; height: number }
/** Text that stands together, such as one box of a table. */
export interface Cell { text: string; x: number; end: number }
export interface Line { page: number; cells: Cell[] }
export type Paper = Line[];

export const lineText = (l: Line) => l.cells.map((c) => c.text).join('  ');

/** Puts the loose pieces of one page back into lines, and splits a line where there is a wide gap. */
export function toLines(pieces: Piece[], page: number): Line[] {
  const rows: { y: number; height: number; pieces: Piece[] }[] = [];
  for (const p of pieces.filter((x) => x.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.find((r) => Math.abs(r.y - p.y) < Math.max(2, Math.min(r.height, p.height) * 0.5));
    if (row) row.pieces.push(p);
    else rows.push({ y: p.y, height: p.height, pieces: [p] });
  }
  return rows.sort((a, b) => a.y - b.y).map((r) => {
    const cells: Cell[] = [];
    for (const p of r.pieces.sort((a, b) => a.x - b.x)) {
      const last = cells[cells.length - 1];
      const gap = last ? p.x - last.end : 0;
      const size = p.height || r.height || 10;
      if (last && gap < size * 1.1) {
        last.text += (gap > size * 0.15 && !/\s$/.test(last.text) ? ' ' : '') + p.text;
        last.end = Math.max(last.end, p.x + p.width);
      } else cells.push({ text: p.text, x: p.x, end: p.x + p.width });
    }
    return { page, cells: cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() })).filter((c) => c.text) };
  });
}

/** Fewer letters than this on all pages together means it is a scan: a picture of a page, with nothing to read. */
const FEWEST_LETTERS = 60;
export const isScan = (paper: Paper) => paper.reduce((n, l) => n + lineText(l).replace(/[^\p{L}\d]/gu, '').length, 0) < FEWEST_LETTERS;
