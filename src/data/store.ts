import { useSyncExternalStore } from 'react';
import { nextDue } from '@/lib/logic';
import { today } from '@/lib/dates';
import { sampleData } from './sample';
import { LIVE, startSync, toBlob, type Saved, type Session } from './sync';
import type { Building, Data, Note, Photo, Policy, Reminder, Repair, Unit, User } from './types';

/**
 * Everything the screens read and change. Changes show at once. In the production build they are also
 * saved on the server (see sync.ts). Otherwise this holds made-up data in the browser.
 */
export { LIVE, type Session } from './sync';

const KEY = 'statewide-sample-v3';
const nothing: Data = { managers: [], buildings: [], units: [], repairs: [], policies: [], reminders: [] };

function load(): Data {
  if (LIVE) return nothing;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return JSON.parse(saved) as Data;
  } catch {
    // Storage is blocked or unreadable: start from the sample.
  }
  return sampleData();
}

let data = load();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function set(next: Data) {
  data = next;
  if (!LIVE) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // Changes still work until the page closes.
    }
  }
  tell();
}

const upsertAll = <T extends { id: string }>(list: T[], items: T[] = []) => items.reduce(upsert, list);

/** Puts in the records as the server saved them, such as a repair with its real number. */
function merge(saved: Saved[]) {
  for (const s of saved) {
    const whole = new Set(s.buildings?.map((b) => b.id));
    data = {
      ...data,
      buildings: upsertAll(data.buildings, s.buildings),
      units: upsertAll(data.units.filter((u) => !whole.has(u.buildingId)), s.units),
      repairs: upsertAll(data.repairs, s.repairs),
      policies: upsertAll(data.policies, s.policies),
      reminders: upsertAll(data.reminders, s.reminders),
    };
  }
  tell();
}

const sync = LIVE ? startSync(set, merge, tell) : null;
const send: NonNullable<typeof sync>['send'] = (...requests) => sync?.send(...requests);

export const useData = (): Data => useSyncExternalStore(subscribe, () => data);

// Hyphens would confuse the addresses in lib/route.ts, so ids have none.
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('');

type Draft<T> = Omit<T, 'id'> & { id?: string };

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}

export function resetSample() {
  if (!LIVE) set(sampleData());
}

// Buildings and apartments

/** Saves a building and matches its apartments to the given labels. Apartments that stay keep their history. */
export function saveBuilding(draft: Draft<Building>, labels: string[]): string {
  const building = { ...draft, id: draft.id ?? newId() };
  const { id, ...body } = building;
  const wanted = [...new Set(labels)];
  const existing = data.units.filter((u) => u.buildingId === id);
  const added: Unit[] = wanted
    .filter((l) => !existing.some((u) => u.label === l))
    .map((label) => ({ id: newId(), buildingId: id, label, tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null }));
  const removed = new Set(existing.filter((u) => !wanted.includes(u.label) && !hasHistory(u.id)).map((u) => u.id));
  set({
    ...data,
    buildings: upsert(data.buildings, building),
    units: [...data.units.filter((u) => !removed.has(u.id)), ...added],
  });
  const units = [...existing.filter((u) => wanted.includes(u.label)), ...added].map((u) => ({ id: u.id, label: u.label }));
  send({ method: 'PUT', path: `/buildings/${id}`, body: { ...body, units } });
  return id;
}

export const hasHistory = (unitId: string) => data.repairs.some((r) => r.unitId === unitId);

export function saveUnit(unit: Unit) {
  set({ ...data, units: upsert(data.units, unit) });
  send({ method: 'PUT', path: `/units/${unit.id}`, body: unit });
}

// Repairs

const byMe = () => sync?.session().me?.name ?? data.managers.find((m) => m.id === viewer)?.name ?? 'Office';

function change(id: string, next: (r: Repair) => Partial<Repair>) {
  set({ ...data, repairs: data.repairs.map((r) => (r.id === id ? { ...r, ...next(r) } : r)) });
}

/** Fresh ids, so two phones can't pick the same one. */
const own = (photos: Photo[]) => photos.map((p) => ({ ...p, id: newId() }));

const upload = (repairId: string, photos: Photo[]) =>
  LIVE
    ? photos.map((p) => ({ method: 'PUT' as const, path: `/repairs/${repairId}/photos/${p.id}?on=${p.on}&after=${p.after ? 1 : 0}`, body: toBlob(p.url) }))
    : [];

/** The number shown at first is a guess. The server gives the real one a moment later. */
export function addRepair(draft: Omit<Repair, 'id' | 'number' | 'notes' | 'approvedBy'>): string {
  const id = newId();
  const number = Math.max(1000, ...data.repairs.map((r) => r.number)) + 1;
  const photos = own(draft.photos);
  set({ ...data, repairs: [...data.repairs, { ...draft, photos, id, number, notes: [], approvedBy: draft.status === 'done' ? byMe() : '' }] });
  send({ method: 'POST', path: '/repairs', body: { ...draft, photos: undefined, id } }, ...upload(id, photos));
  return id;
}

export type RepairChange = Partial<Pick<Repair, 'title' | 'details' | 'urgent' | 'status' | 'worker' | 'scheduledOn' | 'doneOn' | 'workDone' | 'cost'>>;

export function updateRepair(id: string, c: RepairChange) {
  change(id, (r) => ({ ...c, approvedBy: (c.status ?? r.status) !== 'done' ? '' : r.approvedBy || byMe() }));
  send({ method: 'PATCH', path: `/repairs/${id}`, body: c });
}

export function addNote(id: string, text: string) {
  const note: Note = { id: newId(), on: today(), text, by: byMe() };
  change(id, (r) => ({ notes: [...r.notes, note] }));
  send({ method: 'PUT', path: `/repairs/${id}/notes/${note.id}`, body: { on: note.on, text } });
}

export function addPhotos(id: string, added: Photo[]) {
  const photos = own(added);
  change(id, (r) => ({ photos: [...r.photos, ...photos] }));
  send(...upload(id, photos));
}

/** The work is finished. The repair stays open until the office approves it. */
export function sendForReview(id: string, workDone: string, added: Photo[]) {
  const photos = own(added);
  change(id, (r) => ({ status: 'review', workDone, photos: [...r.photos, ...photos] }));
  send(...upload(id, photos), { method: 'POST', path: `/repairs/${id}/review`, body: { workDone } });
}

export function approveRepair(id: string, cost: number | null) {
  updateRepair(id, { status: 'done', doneOn: today(), cost });
}

export function sendBack(id: string, reason: string) {
  const r = data.repairs.find((x) => x.id === id);
  if (!r) return;
  addNote(id, `Sent back by the office: ${reason}`);
  updateRepair(id, { status: r.worker || r.scheduledOn ? 'scheduled' : 'new' });
}

export function deleteRepair(id: string) {
  set({ ...data, repairs: data.repairs.filter((r) => r.id !== id) });
  send({ method: 'DELETE', path: `/repairs/${id}` });
}

// Insurance and dates

type PolicyExtras = 'renewalStartedOn' | 'closedOn' | 'notes' | 'files';
/** The extras can be left out. They then stay as they were. */
export type PolicyDraft = Omit<Draft<Policy>, PolicyExtras> & Partial<Pick<Policy, PolicyExtras>>;

/** Pass renews when this policy replaces an older one, which then moves to the history. */
export function savePolicy(draft: PolicyDraft, renews?: string) {
  const id = draft.id ?? newId();
  const before = data.policies.find((p) => p.id === id);
  const policy: Policy = { renewalStartedOn: null, closedOn: null, notes: '', files: [], ...before, ...draft, id };
  // A file still in the browser is new. A new policy never takes over the files of the one it renews.
  const isNew = (url: string) => url.startsWith('data:');
  policy.files = policy.files
    .filter((f) => isNew(f.url) || before?.files.some((x) => x.id === f.id))
    .map((f) => (isNew(f.url) && !before?.files.some((x) => x.id === f.id) ? { ...f, id: newId() } : f));
  const policies = upsert(data.policies, policy);
  set({ ...data, policies: renews ? policies.map((p) => (p.id === renews ? { ...p, renewedById: id } : p)) : policies });
  if (!LIVE) return;
  const added = policy.files.filter((f) => isNew(f.url) && !before?.files.some((x) => x.id === f.id));
  send(
    { method: 'PUT', path: `/policies/${id}`, body: { ...policy, files: policy.files.map((f) => f.id), renews } },
    ...added.map((f) => ({ method: 'PUT' as const, path: `/policies/${id}/files/${f.id}?${new URLSearchParams({ on: f.on, name: f.name })}`, body: toBlob(f.url) })),
  );
}

export function deletePolicy(id: string) {
  set({
    ...data,
    policies: data.policies.filter((p) => p.id !== id).map((p) => (p.renewedById === id ? { ...p, renewedById: null } : p)),
  });
  send({ method: 'DELETE', path: `/policies/${id}` });
}

export function saveReminder(draft: Draft<Reminder>) {
  const reminder = { ...draft, id: draft.id ?? newId() };
  set({ ...data, reminders: upsert(data.reminders, reminder) });
  send({ method: 'PUT', path: `/reminders/${reminder.id}`, body: reminder });
}

export function finishReminder(r: Reminder) {
  const next = nextDue(r);
  saveReminder({ ...r, doneOn: [...r.doneOn, today()], dueOn: next ?? r.dueOn, closed: next === null });
}

export function deleteReminder(id: string) {
  set({ ...data, reminders: data.reminders.filter((r) => r.id !== id) });
  send({ method: 'DELETE', path: `/reminders/${id}` });
}

// Who is signed in

const sampleSession: Session = { status: 'ready', me: null, users: [], saving: false, offline: false, error: '' };
export const useSession = (): Session => useSyncExternalStore(subscribe, () => sync?.session() ?? sampleSession);
export const dismissError = () => sync?.dismissError();

function live() {
  if (!sync) throw new Error('The sample has no accounts.');
  return sync;
}

// These wait for the server. When it refuses, they throw an Error whose message can be shown as it is.
export const signIn = async (email: string, password: string) => live().signIn(email, password);
export const signOut = async () => live().signOut();
/** For the link in the address `#password-<token>`. Signs the person in as well. */
export const choosePassword = async (token: string, password: string) => live().choosePassword(token, password);
/** Office only. Adds a person when there is no id. Returns the id. */
export async function saveUser(draft: Draft<User>): Promise<string> {
  const user = { ...draft, id: draft.id ?? newId() };
  await live().saveUser(user);
  return user.id;
}
/** Office only. A link for choosing a password, to pass on by text or email. It works once, for 7 days. */
export const createPasswordLink = async (userId: string) => live().createPasswordLink(userId);

/** 'office' or a manager's id. In the sample a menu picks it. Otherwise the sign-in decides. */
export type Viewer = 'office' | string;
const VIEWER_KEY = 'statewide-sample-viewer';
let viewer: Viewer = 'office';
if (!LIVE) {
  try {
    viewer = localStorage.getItem(VIEWER_KEY) ?? 'office';
  } catch {
    // Start as the office.
  }
}

export function setViewer(next: Viewer) {
  viewer = next;
  try {
    localStorage.setItem(VIEWER_KEY, next);
  } catch {
    // Only lasts until the page closes.
  }
  tell();
}

const currentViewer = (): Viewer => {
  const me = sync?.session().me;
  if (LIVE) return me?.role === 'manager' ? me.id : 'office';
  return viewer;
};
export const useViewer = (): Viewer => useSyncExternalStore(subscribe, currentViewer);
