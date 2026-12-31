import { say } from './language';
import type { Data, MarkKind, Unit, UnitMark } from '@/data/types';

/**
 * The colors a mark can have. None is blue or orange, because those already mean vacant and repair.
 * A saved kind holds the place in this list, so only add at the end.
 */
export const MARK_COLORS = [
  { name: say('Red'), fill: '#c4164b', ink: '#fff' },
  { name: say('Purple'), fill: '#7a35d6', ink: '#fff' },
  { name: say('Yellow'), fill: '#ffe34d', ink: '#3b3000' },
  { name: say('Green'), fill: '#1c8a4b', ink: '#fff' },
  { name: say('Brown'), fill: '#7d5139', ink: '#fff' },
  { name: say('Pink'), fill: '#f58ed0', ink: '#480a33' },
  { name: say('Mint'), fill: '#7fe0bd', ink: '#063d2b' },
  { name: say('Gray'), fill: '#5d6472', ink: '#fff' },
];
export const colorOf = (kind: Pick<MarkKind, 'color'>) => MARK_COLORS[kind.color] ?? MARK_COLORS[7];

/** The kinds that every office starts with. The server has the same ones in migration 010. */
export const READY_MARKS: MarkKind[] = [
  { id: 'problem', name: say('Problematic'), color: 0 },
  { id: 'late', name: say('Late on rent'), color: 1 },
  { id: 'watch', name: say('Keep an eye on'), color: 2 },
  { id: 'moving', name: say('Moving out'), color: 3 },
  { id: 'renovate', name: say('Needs renovation'), color: 4 },
];
export const markKinds = (data: Data): MarkKind[] => data.markKinds ?? READY_MARKS;

export interface ShownMark extends UnitMark { kind: MarkKind }

/** The marks on an apartment, in the order of the office's list. */
export function marksOf(data: Data, unit: Unit): ShownMark[] {
  if (!unit.marks?.length) return [];
  return markKinds(data).flatMap((kind) => unit.marks!.filter((m) => m.kindId === kind.id).map((m) => ({ ...m, kind })));
}

/** The kinds that are on at least one of these apartments, for the key to the colors. */
export const kindsUsed = (data: Data, units: Unit[]): MarkKind[] => {
  const used = new Set(units.flatMap((u) => u.marks?.map((m) => m.kindId) ?? []));
  return markKinds(data).filter((k) => used.has(k.id));
};

/** CSS variables that paint something in the colors of these kinds, side by side when there are more. */
export function paint(kinds: MarkKind[]): Record<string, string> | undefined {
  if (!kinds.length) return undefined;
  const part = 100 / kinds.length;
  const stops = kinds.map((k, i) => `${colorOf(k).fill} ${i * part}% ${(i + 1) * part}%`);
  return { '--mark': `linear-gradient(90deg, ${stops.join(', ')})`, '--mark-ink': kinds.length === 1 ? colorOf(kinds[0]).ink : '#fff' };
}

/** The first color that no kind has yet. */
export const freeColor = (kinds: MarkKind[]) => Math.max(0, MARK_COLORS.findIndex((_, i) => !kinds.some((k) => k.color === i)));
