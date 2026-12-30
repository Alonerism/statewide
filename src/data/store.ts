import { useSyncExternalStore } from 'react';
import { nextDue } from '@/lib/logic';
import { today } from '@/lib/dates';
import { sampleData, withAgents } from './sample';
import type { Building, Data, Day, Photo, Policy, Reminder, Repair, Unit } from './types';

/**
 * Holds the data in this browser for now. Screens only use the functions below,
 * so a shared database can replace this file without touching them.
 */
const KEY = 'statewide-sample-v4';

function load(): Data {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return withAgents(JSON.parse(saved) as Data);
  } catch {
    // Storage is blocked or unreadable: start from the sample.
  }
  return sampleData();
}

let data = load();
const listeners = new Set<() => void>();

/** False only in browsers that block storage. Changes then last until the page closes. */
const canStore = (() => {
  try {
    localStorage.setItem(`${KEY}-test`, '1');
    localStorage.removeItem(`${KEY}-test`);
    return true;
  } catch {
    return false;
  }
})();

let saveProblem = '';

/** Changes nothing on screen when saving fails, so the screen never shows more than what is stored. */
function set(next: Data): boolean {
  try {
    if (canStore) localStorage.setItem(KEY, JSON.stringify(next));
    data = next;
    saveProblem = '';
  } catch {
    saveProblem = 'Not saved. The sample ran out of space in this browser. Press Start over at the top to clear it.';
  }
  listeners.forEach((l) => l());
  return saveProblem === '';
}

export function useSaveProblem(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => saveProblem,
  );
}

export function useData(): Data {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => data,
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

type Draft<T> = Omit<T, 'id'> & { id?: string };

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}

export function resetSample() {
  set(sampleData());
}

/** Saves a building and matches its apartments to the given labels. Apartments that stay keep their history. */
export function saveBuilding(draft: Draft<Building>, labels: string[]): string {
  const id = draft.id ?? newId();
  const wanted = [...new Set(labels)];
  const existing = data.units.filter((u) => u.buildingId === id);
  const added: Unit[] = wanted
    .filter((l) => !existing.some((u) => u.label === l))
    .map((label) => ({ id: newId(), buildingId: id, label, tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null }));
  const removed = new Set(existing.filter((u) => !wanted.includes(u.label) && !hasHistory(u.id)).map((u) => u.id));
  set({
    ...data,
    buildings: upsert(data.buildings, { ...draft, id }),
    units: [...data.units.filter((u) => !removed.has(u.id)), ...added],
  });
  return id;
}

export const hasHistory = (unitId: string) => data.repairs.some((r) => r.unitId === unitId);

export function saveUnit(unit: Unit) {
  set({ ...data, units: upsert(data.units, unit) });
}

/** Gives the new id once the repair is stored, or null when it was not. */
export async function addRepair(draft: Omit<Repair, 'id' | 'number' | 'notes' | 'sentBack'>): Promise<string | null> {
  const id = newId();
  const number = Math.max(1000, ...data.repairs.map((r) => r.number)) + 1;
  return set({ ...data, repairs: [...data.repairs, { ...draft, id, number, notes: [], sentBack: '' }] }) ? id : null;
}

export function updateRepair(id: string, change: Partial<Repair>): boolean {
  return set({ ...data, repairs: data.repairs.map((r) => (r.id === id ? { ...r, ...change } : r)) });
}

export function addNote(id: string, text: string) {
  const r = data.repairs.find((x) => x.id === id);
  if (r) updateRepair(id, { notes: [...r.notes, { id: newId(), on: today(), text }] });
}

/** True once the photos are stored. */
export async function addPhotos(id: string, photos: Photo[]): Promise<boolean> {
  const r = data.repairs.find((x) => x.id === id);
  return r !== undefined && updateRepair(id, { photos: [...r.photos, ...photos] });
}

/** The work is finished. The repair stays open until the office approves it. True once it is stored. */
export async function sendForReview(id: string, workDone: string, photos: Photo[]): Promise<boolean> {
  const r = data.repairs.find((x) => x.id === id);
  return r !== undefined && updateRepair(id, { status: 'review', workDone, sentBack: '', photos: [...r.photos, ...photos] });
}

export function approveRepair(id: string, cost: number | null) {
  updateRepair(id, { status: 'done', doneOn: today(), cost, sentBack: '' });
}

/** Rejects finished work. It needs a new visit, so the old date goes. */
export function sendBack(id: string, reason: string) {
  const r = data.repairs.find((x) => x.id === id);
  if (!r) return;
  updateRepair(id, {
    status: 'new',
    scheduledOn: null,
    sentBack: reason,
    notes: [...r.notes, { id: newId(), on: today(), text: `Sent back by the office: ${reason}` }],
  });
}

export function deleteRepair(id: string) {
  set({ ...data, repairs: data.repairs.filter((r) => r.id !== id) });
}

/** Pass renews when this policy replaces an older one, which then moves to the history. */
export function savePolicy(draft: Draft<Policy>, renews?: string) {
  const id = draft.id ?? newId();
  const policies = upsert(data.policies, { ...draft, id });
  set({ ...data, policies: renews ? policies.map((p) => (p.id === renews ? { ...p, renewedById: id } : p)) : policies });
}

export function deletePolicy(id: string) {
  set({
    ...data,
    policies: data.policies.filter((p) => p.id !== id).map((p) => (p.renewedById === id ? { ...p, renewedById: null } : p)),
  });
}

export function saveReminder(draft: Draft<Reminder>) {
  set({ ...data, reminders: upsert(data.reminders, { ...draft, id: draft.id ?? newId() }) });
}

export function finishReminder(r: Reminder, on: Day) {
  const next = nextDue(r, on);
  saveReminder({ ...r, doneOn: [...r.doneOn, on].sort(), dueOn: next ?? r.dueOn, closed: next === null });
}

export function deleteReminder(id: string) {
  set({ ...data, reminders: data.reminders.filter((r) => r.id !== id) });
}

/** Which side of the sample is on screen. With real accounts, the sign-in decides this. */
export type Viewer = 'office' | string;
const VIEWER_KEY = 'statewide-sample-viewer';
let viewer: Viewer = 'office';
try {
  viewer = localStorage.getItem(VIEWER_KEY) ?? 'office';
} catch {
  // Start as the office.
}

export function setViewer(next: Viewer) {
  viewer = next;
  try {
    localStorage.setItem(VIEWER_KEY, next);
  } catch {
    // Only lasts until the page closes.
  }
  listeners.forEach((l) => l());
}

export function useViewer(): Viewer {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => viewer,
  );
}
