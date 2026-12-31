import { useSyncExternalStore } from 'react';
import { nextDue } from '@/lib/logic';
import { today } from '@/lib/dates';
import { sampleData } from './sample';
import { LIVE, startSync, toBlob, type Saved, type Session } from './sync';
import type { Building, Data, Day, ImportColumns, Note, Photo, Policy, Reminder, Repair, Unit, User, Worker } from './types';

/**
 * Everything the screens read and change. Changes show at once. In the production build they are also
 * saved on the server (see sync.ts). Otherwise this holds made-up data in the browser.
 */
export { LIVE, type Session } from './sync';

const KEY = 'statewide-sample-v8';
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

/** False only in browsers that block storage. The sample's changes then last until the page closes. */
const canStore = !LIVE && (() => {
  try {
    localStorage.setItem(`${KEY}-test`, '1');
    localStorage.removeItem(`${KEY}-test`);
    return true;
  } catch {
    return false;
  }
})();

let saveProblem = '';

/** In the sample, changes nothing on screen when saving fails, so the screen never shows more than what is stored. */
function set(next: Data): boolean {
  try {
    if (canStore) localStorage.setItem(KEY, JSON.stringify(next));
    data = next;
    saveProblem = '';
  } catch {
    saveProblem = 'Not saved. The sample ran out of space in this browser. Press Start over at the top to clear it.';
  }
  tell();
  return saveProblem === '';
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
      workers: s.workers ? upsertAll(data.workers ?? [], s.workers) : data.workers,
      policies: upsertAll(data.policies, s.policies),
      reminders: upsertAll(data.reminders, s.reminders),
    };
  }
  tell();
}

const sync = LIVE ? startSync(set, merge, tell) : null;
const send: NonNullable<typeof sync>['send'] = (...requests) => sync?.send(...requests);
const deliver: NonNullable<typeof sync>['deliver'] = async (request) => (sync ? sync.deliver(request) : true);

/** Shown when the browser has no room for the sample. With the server, `useSession().error` covers it. */
export const useSaveProblem = (): string => useSyncExternalStore(subscribe, () => saveProblem);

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

const byMe = () => sync?.session().viewedBy?.name ?? sync?.session().me?.name ?? data.managers.find((m) => m.id === viewer)?.name ?? 'Office';

function change(id: string, next: (r: Repair) => Partial<Repair>): boolean {
  return set({ ...data, repairs: data.repairs.map((r) => (r.id === id ? { ...r, ...next(r) } : r)) });
}

/** Fresh ids, so two phones can't pick the same one. */
const own = (photos: Photo[]) => photos.map((p) => ({ ...p, id: newId() }));

const upload = (repairId: string, photos: Photo[]) =>
  LIVE
    ? photos.map((p) => ({ method: 'PUT' as const, path: `/repairs/${repairId}/photos/${p.id}?on=${p.on}&after=${p.after ? 1 : 0}`, body: toBlob(p.url) }))
    : [];

/**
 * Gives the new repair's id once it is really saved, or null when it was not. Until then the caller must keep what was
 * typed. With the server, nothing shows as sent before the server has it.
 */
export async function addRepair(draft: Omit<Repair, 'id' | 'number' | 'notes' | 'approvedBy' | 'sentBack'>): Promise<string | null> {
  const id = newId();
  const number = Math.max(1000, ...data.repairs.map((r) => r.number)) + 1;
  const photos = own(draft.photos);
  if (!LIVE && !set({ ...data, repairs: [...data.repairs, { ...draft, photos, id, number, notes: [], sentBack: '', approvedBy: draft.status === 'done' ? byMe() : '' }] })) return null;
  const saved = deliver({ method: 'POST', path: '/repairs', body: { ...draft, photos: undefined, id } });
  // A refused photo shows as an error. It does not undo the report, or people would send that twice.
  await Promise.all(upload(id, photos).map(deliver));
  return (await saved) ? id : null;
}

export type RepairChange = Partial<Pick<Repair, 'title' | 'details' | 'urgent' | 'type' | 'status' | 'worker' | 'scheduledOn' | 'doneOn' | 'workDone' | 'cost' | 'sentBack' | 'hours' | 'finishedOn' | 'managerSays' | 'workerPhone' | 'toldOn'>>;

/** False when the sample had no room for it. */
export function updateRepair(id: string, c: RepairChange): boolean {
  const shown = change(id, (r) => ({ ...c, ...((c.status ?? r.status) === 'done' ? { approvedBy: r.approvedBy || byMe(), sentBack: '' } : { approvedBy: '' }) }));
  send({ method: 'PATCH', path: `/repairs/${id}`, body: c });
  return shown;
}

/** The manager's answer to "Is it fixed?", for the office's weekly check. */
export function answerFixed(id: string, says: '' | 'yes' | 'no') {
  change(id, () => ({ managerSays: says }));
  send({ method: 'PUT', path: `/repairs/${id}/manager-says`, body: { says } });
}

export function addNote(id: string, text: string) {
  const note: Note = { id: newId(), on: today(), text, by: byMe() };
  change(id, (r) => ({ notes: [...r.notes, note] }));
  send({ method: 'PUT', path: `/repairs/${id}/notes/${note.id}`, body: { on: note.on, text } });
}

/** True once every photo is really saved. */
export async function addPhotos(id: string, added: Photo[]): Promise<boolean> {
  const photos = own(added);
  if (!LIVE && !change(id, (r) => ({ photos: [...r.photos, ...photos] }))) return false;
  return (await Promise.all(upload(id, photos).map(deliver))).every(Boolean);
}

export type Work = Pick<Repair, 'worker' | 'workDone' | 'cost'> & { hours: number | null };

/** The worker is finished. The repair stays open until the office has checked it. True once this is really saved. */
export async function finishWork(id: string, work: Work, added: Photo[]): Promise<boolean> {
  const photos = own(added);
  const before = data.repairs.find((r) => r.id === id);
  // Correcting a report must not move the day it was finished, or undo the manager's answer.
  const again = before?.status === 'review';
  const next: RepairChange = { ...work, status: 'review', sentBack: '', finishedOn: again ? (before.finishedOn ?? today()) : today(), ...(!again && { managerSays: '' }) };
  if (!LIVE) return change(id, (r) => ({ ...next, photos: [...r.photos, ...photos] }));
  // The photos go first, so the office never checks a repair whose pictures are still on their way.
  const uploads = upload(id, photos).map(deliver);
  const sent = deliver({ method: 'PATCH', path: `/repairs/${id}`, body: next });
  await Promise.all(uploads);
  return sent;
}

/** Checked with the manager. It counts from the day the work was finished, not from the day of the call. */
export const closeRepair = (r: Repair) => updateRepair(r.id, { status: 'done', doneOn: r.finishedOn ?? today() });

/** The check showed that it is not fixed. It has to be passed on again. */
export function sendBack(id: string, reason: string) {
  const note: Note = { id: newId(), on: today(), text: `Still open: ${reason}`, by: byMe() };
  change(id, (r) => ({ status: 'new', scheduledOn: null, sentBack: reason, managerSays: '', worker: '', workerPhone: '', toldOn: null, notes: [...r.notes, note] }));
  send({ method: 'PUT', path: `/repairs/${id}/notes/${note.id}`, body: { on: note.on, text: note.text } }, { method: 'POST', path: `/repairs/${id}/send-back`, body: { reason } });
}

// Workers

/** Another worker has to be sent the job again, so toldOn empties. A new day alone does not change that. */
export function assignWorker(r: Repair, worker: string, workerPhone: string, scheduledOn: Day | null) {
  const same = r.worker === worker && r.workerPhone === workerPhone;
  updateRepair(r.id, { status: 'scheduled', worker, workerPhone, scheduledOn, toldOn: same ? (r.toldOn ?? null) : null });
}

/** The worker was sent this job, by text, email or phone. */
export const markTold = (id: string) => updateRepair(id, { toldOn: today() });

export function saveWorker(draft: Draft<Worker>): string {
  const worker = { ...draft, id: draft.id ?? newId() };
  const { id, ...body } = worker;
  set({ ...data, workers: upsert(data.workers ?? [], worker) });
  send({ method: 'PUT', path: `/workers/${id}`, body });
  return id;
}

/** Only takes them off the list. Their repairs keep their name. */
export function deleteWorker(id: string) {
  set({ ...data, workers: data.workers?.filter((w) => w.id !== id) });
  send({ method: 'DELETE', path: `/workers/${id}` });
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

export function finishReminder(r: Reminder, on: Day) {
  const next = nextDue(r, on);
  saveReminder({ ...r, doneOn: [...r.doneOn, on].sort(), dueOn: next ?? r.dueOn, closed: next === null });
}

export function deleteReminder(id: string) {
  set({ ...data, reminders: data.reminders.filter((r) => r.id !== id) });
  send({ method: 'DELETE', path: `/reminders/${id}` });
}

// Who is signed in

const sampleSession: Session = { status: 'ready', me: null, viewedBy: null, users: [], saving: false, offline: false, error: '' };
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

// Links that open without a password.
/** For the link in the address `#m-<token>`, which opens a manager's or dispatcher's own page on one device. See sync.ts. */
export const enterWithLink = async (token: string, open: boolean) => live().enterWithLink(token, open);
/** A second one-time link, for the icon on the home screen of a phone that is already in. */
export const createHomeLink = async () => live().createHomeLink();
/** Owner only. Shows StateWide as this person, or as the owner again with null. */
export const viewAs = async (userId: string | null) => live().viewAs(userId);
export const createEntryLink = async (userId: string) => live().createEntryLink(userId);
export const removeEntryLinks = async (userId: string) => live().removeEntryLinks(userId);
/** The worker's page for one repair. The sample has no real address to open, so its links open the page inside the sample. */
export const createJobLink = async (repairId: string) => (sync ? sync.createJobLink(repairId) : `https://statewide.example/#job-${repairId}`);
export const removeJobLinks = async (repairId: string) => live().removeJobLinks(repairId);

// Files from Yardi. Office only, and not in the sample. These also throw an Error whose message can be shown as it is.
export const listImports = async () => live().imports.list();
/** Takes an .xlsx or .csv file and gives the id to open it with. */
export const addImport = async (file: File) => live().imports.add(file);
export const openImport = async (id: string) => live().imports.open(id);
/** Remembered for every later file with the same headings. `property` is only for a file without a property column. */
export const setImportColumns = async (id: string, choice: { headingRow: number; columns: ImportColumns; property: string }) => live().imports.setColumns(id, choice);
/** Saves the changes with these ids and wipes the file. Gives the number saved. */
export const approveImport = async (id: string, changes: string[]) => live().imports.approve(id, changes);
/** Saves nothing and wipes the file. */
export const dismissImport = async (id: string) => live().imports.dismiss(id);
export const listSendKeys = async () => live().imports.keys();
/** Gives the secret for the office computer. It can't be shown again. */
export const addSendKey = async (name: string) => live().imports.addKey(name);
/** Off for a new key. See SendKey.automatic. */
export const setSendKeyAutomatic = async (id: string, automatic: boolean) => live().imports.setAutomatic(id, automatic);
export const revokeSendKey = async (id: string) => live().imports.revokeKey(id);

/** 'office', 'dispatch' or a manager's id. The bar at the top picks it, in the sample. Otherwise the sign-in decides. */
export type Viewer = 'office' | 'dispatch' | string;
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
  if (!LIVE) {
    try {
      localStorage.setItem(VIEWER_KEY, next);
    } catch {
      // Only lasts until the page closes.
    }
  }
  tell();
}

const currentViewer = (): Viewer => {
  const me = sync?.session().me;
  if (LIVE && me?.role === 'manager') return me.id;
  if (LIVE && me?.role === 'dispatcher') return 'dispatch';
  return LIVE ? 'office' : viewer;
};
export const useViewer = (): Viewer => useSyncExternalStore(subscribe, currentViewer);
