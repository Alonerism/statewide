import { useSyncExternalStore } from 'react';
import { nextDue } from '@/lib/logic';
import { today } from '@/lib/dates';
import { markKinds } from '@/lib/marks';
import { currentLanguage, showIn, t, type Language } from '@/lib/language';
import { newId } from './ids';
import { listenToPage, phone, tellPage } from './phone';
import { keepPaper } from './papers';
import { sampleData } from './sample';
import { LIVE, startSync, toBlob, type Saved, type Session } from './sync';
import type { Building, Data, Day, ImportColumns, InsuranceUpdates, MarkKind, Note, Photo, Policy, Reminder, Repair, SendingPage, Unit, UnitMark, User, Worker } from './types';

/**
 * Everything the screens read and change. Changes show at once. In the production build they are also
 * saved on the server (see sync.ts). Otherwise this holds made-up data in the browser.
 */
export { LIVE, type Session } from './sync';
export { newId } from './ids';

const KEY = 'statewide-sample-v9';
const nothing: Data = { managers: [], buildings: [], units: [], repairs: [], policies: [], reminders: [] };

function load(): Data {
  if (LIVE) return nothing;
  if (phone) return sampleData();
  try {
    const saved = localStorage.getItem(KEY);
    // Nobody can change the dispatcher in the sample, so a kept copy takes the name of this build.
    if (saved) return { ...(JSON.parse(saved) as Data), dispatchers: sampleData().dispatchers };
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
const canStore = !LIVE && !phone && (() => {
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
    if (phone) tellPage({ kind: 'data', data });
    saveProblem = '';
  } catch {
    saveProblem = t('Not saved. The sample ran out of space in this browser. Press Start over at the top to clear it.');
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
      managers: upsertAll(data.managers, s.managers),
      markKinds: s.markKinds ?? data.markKinds,
      updates: s.updates ?? data.updates,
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

type Draft<T> = Omit<T, 'id'> & { id?: string };

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}

export function resetSample() {
  if (!LIVE) set(sampleData());
}

/** A change made on the phone that the sample shows in a frame. See ui/PhoneView.tsx. */
export function takeFromPhone(next: Data) {
  if (!LIVE) set(next);
}

// Buildings and apartments

/**
 * Saves a building and matches its apartments to the given labels. Apartments that stay keep their history.
 * `was` here and below is the record as it was when the form opened. The server then keeps what someone else changed meanwhile.
 */
export function saveBuilding(draft: Draft<Building>, labels: string[], was?: Building & { units: string[] }): string {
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
  send({ method: 'PUT', path: `/buildings/${id}`, body: { ...body, units, was } });
  return id;
}

export const hasHistory = (unitId: string) => data.repairs.some((r) => r.unitId === unitId) || data.units.some((u) => u.id === unitId && !!u.marks?.length);

export function saveUnit(unit: Unit, was?: Unit) {
  const before = data.units.find((u) => u.id === unit.id);
  // Someone moved out. The server writes this down too, and then answers with its own list.
  const left = before?.tenant && !unit.tenant ? [{ name: before.tenant, until: today() }] : [];
  set({ ...data, units: upsert(data.units, left.length ? { ...unit, past: [...left, ...(before!.past ?? [])] } : unit) });
  send({ method: 'PUT', path: `/units/${unit.id}`, body: { ...unit, was } });
}

// Marks on apartments, for the office only

const setMarks = (unitId: string, next: (marks: UnitMark[]) => UnitMark[]) =>
  set({ ...data, units: data.units.map((u) => (u.id === unitId ? { ...u, marks: next(u.marks ?? []) } : u)) });

/** Adds a mark, or corrects the one with this id. A new reason also carries who wrote it and when. */
export function saveMark(unit: Unit, draft: { id?: string; kindId: string; reason: string }) {
  const id = draft.id ?? newId();
  const { kindId, reason } = draft;
  setMarks(unit.id, (marks) => upsert(marks, { id, kindId, reason, by: byMe(), on: today(), tenant: unit.tenant }));
  send({ method: 'PUT', path: `/units/${unit.id}/marks/${id}`, body: { kindId, reason, on: today() } });
}

export function removeMark(unitId: string, markId: string) {
  setMarks(unitId, (marks) => marks.filter((m) => m.id !== markId));
  send({ method: 'DELETE', path: `/units/${unitId}/marks/${markId}` });
}

/** Puts back a mark that was taken off a moment ago, as it was. */
export function restoreMark(unitId: string, mark: UnitMark) {
  setMarks(unitId, (marks) => upsert(marks, mark));
  send({ method: 'POST', path: `/units/${unitId}/marks/${mark.id}/restore` });
}

export function saveMarkKind(draft: Draft<MarkKind>): string {
  const kind = { ...draft, id: draft.id ?? newId() };
  set({ ...data, markKinds: upsert(markKinds(data), kind) });
  send({ method: 'PUT', path: `/mark-kinds/${kind.id}`, body: { name: kind.name, color: kind.color } });
  return kind.id;
}

/** Only for a kind that no apartment has. The server refuses the others. */
export function deleteMarkKind(id: string) {
  set({ ...data, markKinds: markKinds(data).filter((k) => k.id !== id) });
  send({ method: 'DELETE', path: `/mark-kinds/${id}` });
}

// Repairs

const byMe = () => sync?.session().viewedBy?.name ?? sync?.session().me?.name ?? data.managers.find((m) => m.id === viewer)?.name ?? 'Office';

function change(id: string, next: (r: Repair) => Partial<Repair>): boolean {
  return set({ ...data, repairs: data.repairs.map((r) => (r.id === id ? { ...r, ...next(r) } : r)) });
}

const upload = (repairId: string, photos: Photo[]) =>
  LIVE
    ? photos.map((p) => ({ method: 'PUT' as const, path: `/repairs/${repairId}/photos/${p.id}?on=${p.on}&after=${p.after ? 1 : 0}&receipt=${p.receipt ? 1 : 0}`, body: toBlob(p.url) }))
    : [];

/**
 * Gives the new repair's id once it is really saved, or null when it was not. Until then the caller must keep what was
 * typed. With the server, nothing shows as sent before the server has it.
 *
 * The form picks the id, with newId(), and uses the same one each time it tries. Then sending again after a lost answer
 * or a closed page corrects the first report instead of adding a second one. The same goes for the ids of the photos.
 */
export async function addRepair(draft: Omit<Repair, 'number' | 'notes' | 'approvedBy' | 'sentBack'>): Promise<string | null> {
  const { id, photos } = draft;
  const number = Math.max(1000, ...data.repairs.map((r) => r.number)) + 1;
  if (!LIVE && !set({ ...data, repairs: [...data.repairs, { ...draft, number, notes: [], sentBack: '', seenBy: currentViewer() === 'office' ? byMe() : '', approvedBy: draft.status === 'done' ? byMe() : '' }] })) return null;
  const saved = deliver({ method: 'POST', path: '/repairs', body: { ...draft, photos: undefined } }, true);
  const sent = await Promise.all(upload(id, photos).map((p) => deliver(p, true)));
  return (await saved) && sent.every(Boolean) ? id : null;
}

export type RepairChange = Partial<Pick<Repair, 'title' | 'details' | 'urgent' | 'type' | 'status' | 'worker' | 'scheduledOn' | 'doneOn' | 'workDone' | 'cost' | 'sentBack' | 'hours' | 'finishedOn' | 'managerSays' | 'workerPhone' | 'toldOn' | 'putAwayOn' | 'buildingId' | 'unitId'>>;

/** The same fields as they are now, for the server to compare. */
const before = (r: Partial<Repair> | undefined, c: RepairChange) => r && Object.fromEntries(Object.keys(c).map((k) => [k, r[k as keyof RepairChange] ?? null]));

/** A new step or another worker brings back a job that was put away. The server does the same. */
const movesOn = (r: Repair, c: RepairChange) => c.putAwayOn === undefined && ((c.status ?? r.status) !== r.status || (c.worker ?? r.worker) !== r.worker);

/** False when the sample had no room for it. `was` is the repair as the form showed it, if there was a form. */
export function updateRepair(id: string, c: RepairChange, was = data.repairs.find((r) => r.id === id)): boolean {
  const shown = change(id, (r) => ({ ...c, ...undone(r, c), ...((c.status ?? r.status) !== 'scheduled' || (c.worker ?? r.worker) !== r.worker || (c.scheduledOn !== undefined && c.scheduledOn !== r.scheduledOn) ? { stuck: '' } : {}), ...((c.status ?? r.status) === 'done' ? { approvedBy: r.approvedBy || byMe(), sentBack: '' } : { approvedBy: '' }), ...(movesOn(r, c) && { putAwayOn: null }), ...(c.urgent && { seenBy: r.seenBy || byMe() }) }));
  send({ method: 'PATCH', path: `/repairs/${id}`, body: { ...c, was: before(was, c) } });
  return shown;
}

/** The banner goes away on every office screen, and the manager sees that someone has it. */
export function markSeen(id: string) {
  change(id, (r) => ({ seenBy: r.seenBy || byMe() }));
  send({ method: 'POST', path: `/repairs/${id}/seen` });
}

/** This manager did not pick up. Everyone who makes the weekly calls sees it. */
export function markMissed(managerId: string) {
  set({ ...data, managers: data.managers.map((m) => (m.id === managerId ? { ...m, missedAt: new Date().toISOString() } : m)) });
  send({ method: 'PUT', path: `/managers/${managerId}/missed` });
}

/** The manager's answer to "Is it fixed?", for the office's weekly check. */
export function answerFixed(id: string, says: '' | 'yes' | 'no') {
  change(id, () => ({ managerSays: says }));
  send({ method: 'PUT', path: `/repairs/${id}/manager-says`, body: { says } });
}

/** What was done so far moves to the earlier visits, so the next report doesn't replace it. The server does the same. */
function archived(r: Repair, why: string): Partial<Repair> {
  const nothing = !r.workDone && r.cost === null && r.hours == null;
  const visit = { on: r.finishedOn ?? r.doneOn ?? today(), worker: r.worker, workDone: r.workDone, cost: r.cost, hours: r.hours ?? null, why };
  return { earlier: nothing ? r.earlier : [...(r.earlier ?? []), visit], workDone: '', cost: null, hours: null, finishedOn: null, worker: '', workerPhone: '', toldOn: null, scheduledOn: null, managerSays: '', stuck: '' };
}

/** Sent back by mistake: the same report returns, so it is no earlier visit any more. The server does the same. */
function undone(r: Repair, c: RepairChange): Partial<Repair> {
  const last = r.earlier?.[r.earlier.length - 1];
  return r.status === 'new' && c.status === 'review' && last && last.workDone === c.workDone && last.worker === c.worker && last.cost === c.cost && last.hours === (c.hours ?? null)
    ? { earlier: r.earlier!.slice(0, -1) } : {};
}

/** Closed by mistake, or broken again. */
export function reopenRepair(r: Repair) {
  change(r.id, () => ({ ...archived(r, ''), status: 'new', doneOn: null, approvedBy: '' }));
  send({ method: 'PATCH', path: `/repairs/${r.id}`, body: { status: 'new', doneOn: null, scheduledOn: null, was: { status: r.status } } });
}

/** Shows at once. True once the server has it, and false if it was refused, so the text can go back in its field. */
export async function addNote(id: string, text: string): Promise<boolean> {
  const note: Note = { id: newId(), on: today(), text, by: byMe() };
  change(id, (r) => ({ notes: [...r.notes, note] }));
  return deliver({ method: 'PUT', path: `/repairs/${id}/notes/${note.id}`, body: { on: note.on, text } });
}

/** Receipts go in their own list, so nobody outside the office ever gets them. */
const withPhotos = (r: Repair, added: Photo[]): Partial<Repair> => {
  const receipts = [...(r.receipts ?? []), ...added.filter((p) => p.receipt)];
  return { photos: [...r.photos, ...added.filter((p) => !p.receipt)], ...(receipts.length && { receipts }) };
};

/** True once every photo is really saved. */
export async function addPhotos(id: string, photos: Photo[]): Promise<boolean> {
  if (!LIVE && !change(id, (r) => withPhotos(r, photos))) return false;
  return (await Promise.all(upload(id, photos).map((p) => deliver(p)))).every(Boolean);
}

export type Work = Pick<Repair, 'worker' | 'workDone' | 'cost'> & { hours: number | null };

/** The worker is finished. The repair stays open until the office has checked it. True once this is really saved. */
export async function finishWork(id: string, work: Work, photos: Photo[], was: Partial<Repair> | undefined = data.repairs.find((r) => r.id === id)): Promise<boolean> {
  // Correcting a report must not move the day it was finished, or undo the manager's answer.
  const again = was?.status === 'review';
  const next: RepairChange = { ...work, status: 'review', sentBack: '', finishedOn: again ? (was.finishedOn ?? today()) : today(), ...(!again && { managerSays: '' }) };
  if (!LIVE) return change(id, (r) => ({ ...next, stuck: '', ...withPhotos(r, photos) }));
  // The photos go first, so the office never checks a repair whose pictures are still on their way.
  const uploads = upload(id, photos).map((p) => deliver(p));
  const sent = deliver({ method: 'PATCH', path: `/repairs/${id}`, body: { ...next, was: before(was, next) } });
  // What did not get through stays in the form. Sending it again adds nothing twice.
  return (await Promise.all([sent, ...uploads])).every(Boolean);
}

/** Checked with the manager. It counts from the day the work was finished, not from the day of the call. */
export const closeRepair = (r: Repair) => updateRepair(r.id, { status: 'done', doneOn: r.finishedOn ?? today() });

/** The check showed that it is not fixed. It has to be passed on again. */
export function sendBack(id: string, reason: string) {
  const note: Note = { id: newId(), on: today(), text: `Still open: ${reason}`, by: byMe() };
  change(id, (r) => ({ ...archived(r, reason), status: 'new', sentBack: reason, notes: [...r.notes, note] }));
  send({ method: 'PUT', path: `/repairs/${id}/notes/${note.id}`, body: { on: note.on, text: note.text } }, { method: 'POST', path: `/repairs/${id}/send-back`, body: { reason } });
}

/** For the sample, where the worker's page runs on the same data. A real worker's link does this through data/job.ts. */
export function markStuck(id: string, reason: string) {
  change(id, (r) => ({ stuck: reason, notes: [...r.notes, { id: newId(), on: today(), text: `Not finished yet: ${reason}`, by: r.worker || 'Worker' }] }));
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
  const old = data.workers?.find((w) => w.id === id);
  // A corrected name or number also reaches the jobs that this worker still has.
  const has = (r: Repair) => old && (r.status === 'new' || r.status === 'scheduled') && r.worker === old.name && (!r.workerPhone || r.workerPhone === old.phone);
  set({ ...data, workers: upsert(data.workers ?? [], worker), repairs: old ? data.repairs.map((r) => (has(r) ? { ...r, worker: worker.name, workerPhone: worker.phone } : r)) : data.repairs });
  send({ method: 'PUT', path: `/workers/${id}`, body });
  return id;
}

/** Only takes them off the list. Their repairs keep their name. */
export function deleteWorker(id: string) {
  set({ ...data, workers: data.workers?.filter((w) => w.id !== id) });
  send({ method: 'DELETE', path: `/workers/${id}` });
}

/** A manager takes back their own request. The server refuses once the office has passed it on. True once it is gone. */
export async function cancelRequest(id: string): Promise<boolean> {
  if (!LIVE) return set({ ...data, repairs: data.repairs.filter((r) => r.id !== id) });
  const gone = await deliver({ method: 'POST', path: `/repairs/${id}/cancel` });
  if (gone) set({ ...data, repairs: data.repairs.filter((r) => r.id !== id) });
  return gone;
}

export function deleteRepair(id: string) {
  set({ ...data, repairs: data.repairs.filter((r) => r.id !== id) });
  send({ method: 'DELETE', path: `/repairs/${id}` });
}

// Insurance and dates

type PolicyExtras = 'renewalStartedOn' | 'closedOn' | 'notes' | 'files' | 'insured' | 'lender' | 'covers' | 'caveats';
/** The extras can be left out. They then stay as they were. */
export type PolicyDraft = Omit<Draft<Policy>, PolicyExtras> & Partial<Pick<Policy, PolicyExtras>>;

/** Pass renews when this policy replaces an older one, which then moves to the history. */
export function savePolicy(draft: PolicyDraft, renews?: string, was = data.policies.find((p) => p.id === draft.id)) {
  const id = draft.id ?? newId();
  const before = data.policies.find((p) => p.id === id);
  const policy: Policy = { renewalStartedOn: null, closedOn: null, notes: '', files: [], ...before, ...draft, id };
  // A file still in the browser is new. A new policy never takes over the files of the one it renews.
  const isNew = (url: string) => url.startsWith('data:');
  policy.files = policy.files
    .filter((f) => isNew(f.url) || before?.files.some((x) => x.id === f.id))
    .map((f) => (isNew(f.url) && !before?.files.some((x) => x.id === f.id) ? { ...f, id: newId() } : f));
  // This browser has little room, so in the sample the papers go to a bigger store of their own.
  if (!LIVE) policy.files = policy.files.map((f) => (isNew(f.url) && f.url.length > 50_000 ? { ...f, url: keepPaper(f) } : f));
  const policies = upsert(data.policies, policy);
  set({ ...data, policies: renews ? policies.map((p) => (p.id === renews ? { ...p, renewedById: id } : p)) : policies });
  if (!LIVE) return;
  const added = policy.files.filter((f) => isNew(f.url) && !before?.files.some((x) => x.id === f.id));
  send(
    { method: 'PUT', path: `/policies/${id}`, body: { ...policy, files: policy.files.map((f) => f.id), renews, was: was && { ...was, files: was.files.map((f) => f.id) } } },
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

/** Nothing is sent yet. The server starts to send once it runs online, and reads these choices then. */
export function saveUpdates(updates: InsuranceUpdates) {
  set({ ...data, updates });
  send({ method: 'PUT', path: '/insurance-updates', body: updates });
}

export function saveReminder(draft: Draft<Reminder>, was = data.reminders.find((r) => r.id === draft.id)) {
  const reminder = { ...draft, id: draft.id ?? newId() };
  set({ ...data, reminders: upsert(data.reminders, reminder) });
  send({ method: 'PUT', path: `/reminders/${reminder.id}`, body: { ...reminder, was } });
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
/** A phone in a frame first waits for the data of the page around it, or its forms would start from an old copy. */
const waitingSession: Session = { ...sampleSession, status: 'loading' };
let fed = !phone;
export const useSession = (): Session => useSyncExternalStore(subscribe, () => sync?.session() ?? (fed ? sampleSession : waitingSession));
export const dismissError = () => sync?.dismissError();

/** Kept for this person on every device they use. The owner keeps their own language while looking at someone else's view. */
export function chooseLanguage(language: Language) {
  showIn(language);
  sync?.chooseLanguage(language);
}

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
export const createJobLink = async (repairId: string) => (sync ? sync.createJobLink(repairId, data.repairs.find((r) => r.id === repairId)?.worker ?? '') : `https://statewide.example/#job-${repairId}`);
export const removeJobLinks = async (repairId: string) => live().removeJobLinks(repairId);

// Texts and emails that StateWide sends by itself. Use these only when `data.sending` says that one is connected.
/** Sends the job to its worker. The repair's `sent` then tells how it went, and `toldOn` is set when it went out. */
export async function sendJob(repairId: string, by: 'text' | 'email') {
  if (sync) return sync.sendJob(repairId, by, currentLanguage());
  await new Promise((ok) => setTimeout(ok, 700));
  const r = data.repairs.find((x) => x.id === repairId);
  if (!r) return;
  const worker = data.workers?.find((w) => w.name === r.worker);
  set({ ...data, repairs: data.repairs.map((x) => (x.id === repairId ? { ...x, toldOn: today(), sent: { by, state: by === 'text' ? 'delivered' : 'sent', why: '' } } : x)) });
  samplePage = { ...samplePage, messages: [{ id: newId(), channel: by, about: 'job', repairId, name: r.worker, address: (by === 'email' ? worker?.email : r.workerPhone || worker?.phone) ?? '', subject: r.title, state: by === 'text' ? 'delivered' : 'sent', why: '', at: new Date().toISOString(), by: '' }, ...samplePage.messages] };
}
/** The sample has no service to connect, so it only plays that there is one. */
let samplePage: SendingPage = { text: null, email: null, practice: true, messages: [] };
const samplePlays = (channel: 'text' | 'email', on: boolean) => {
  set({ ...data, sending: { text: false, email: false, failed: 0, ...data.sending, [channel]: on } });
  return readSample();
};
const readSample = (): SendingPage => {
  const play = (channel: 'text' | 'email', from: string) => (data.sending?.[channel] ? { provider: 'practice' as const, from, by: '', on: new Date().toISOString(), works: true } : null);
  return { ...samplePage, text: play('text', '(555) 555-0100'), email: play('email', 'office@statewide.example') };
};
// Office only. These throw an Error whose message can be shown as it is.
export const readSending = async (): Promise<SendingPage> => (sync ? sync.sending.page() : readSample());
/** Checks the details with the service first. `choose` holds the numbers when the account has more than one. */
export const connectSending = async (channel: 'text' | 'email', account: object) => (sync ? sync.sending.connect(channel, account) : { page: samplePlays(channel, true), choose: null });
export const disconnectSending = async (channel: 'text' | 'email') => (sync ? sync.sending.disconnect(channel) : samplePlays(channel, false));
export async function testSending(channel: 'text' | 'email', to: string): Promise<SendingPage> {
  if (sync) return sync.sending.test(channel, to);
  samplePage = { ...samplePage, messages: [{ id: newId(), channel, about: 'test', repairId: null, name: t('Test'), address: to, subject: 'StateWide test', state: channel === 'text' ? 'delivered' : 'sent', why: '', at: new Date().toISOString(), by: '' }, ...samplePage.messages] };
  return readSample();
}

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
let viewer: Viewer = phone || 'office';
if (!LIVE && !phone) {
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

if (phone) {
  listenToPage((m) => {
    if (m.kind === 'data') {
      data = m.data as Data;
      fed = true;
      tell();
    }
    if (m.kind === 'open') location.hash = m.route as string;
    // The office works on a computer. On this page its steps are buttons.
    const r = data.repairs.find((x) => x.id === m.id);
    if (r && m.kind === 'pass') updateRepair(r.id, { status: 'scheduled' });
    if (r && m.kind === 'close') closeRepair(r);
    if (r && m.kind === 'back') sendBack(r.id, m.reason as string);
  });
  tellPage({ kind: 'ready', data });
}
