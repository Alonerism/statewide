/** Calendar dates are local 'YYYY-MM-DD' strings, so they never shift with the time zone. */
export type Day = string;

export interface Building {
  id: string;
  code: string;
  name: string;
  address: string;
  notes: string;
  color: number;
}

/** Something the office can say about an apartment, such as Problematic. Office only. */
export interface MarkKind {
  id: string;
  name: string;
  /** The place in MARK_COLORS, in lib/marks.ts. */
  color: number;
}

/** A mark on one apartment, with the reason in words. Office only. */
export interface UnitMark {
  id: string;
  kindId: string;
  reason: string;
  by: string;
  on: Day;
  /** Who lived there when it was written. Empty when it was vacant. */
  tenant: string;
}

export interface Unit {
  id: string;
  buildingId: string;
  label: string;
  tenant: string;
  phone: string;
  notes: string;
  rent: number | null;
  leaseEndsOn: Day | null;
  /** Who lived here before, newest first. Office only. */
  past?: { name: string; until: Day }[];
  marks?: UnitMark[];
}

/** A manager who looks after buildings and sends in requests. */
export interface Manager {
  id: string;
  name: string;
  phone?: string;
  buildingIds: string[];
  /** The exact moment they did not pick up during the weekly calls, as an ISO time. Office only. */
  missedAt?: string | null;
}

/** Someone who does the repairs. They never sign in: each job reaches them as a link. */
export interface Worker {
  id: string;
  name: string;
  phone: string;
  email: string;
}

/** Picks the worker for each job that the office passes on. */
export interface Dispatcher {
  id: string;
  name: string;
  phone: string;
}

export type Role = 'office' | 'manager' | 'dispatcher';

/** Someone who can sign in. */
export interface User {
  id: string;
  name: string;
  /** Empty for a manager who only uses a personal link. */
  email: string;
  phone: string;
  role: Role;
  /** The buildings a manager looks after. The office sees all of them. */
  buildingIds: string[];
  /** The first page of someone in the office. */
  opensOn?: 'home' | 'check';
  /** May switch between everybody's views. */
  owner?: boolean;
  /** What they read StateWide in. Empty until they pick one, and their device then decides. */
  language?: '' | 'en' | 'es';
  /** False once the person may no longer sign in. */
  active: boolean;
}

/**
 * 'scheduled' means the job was passed on, with or without a worker's name and a day.
 * 'review' means the worker is finished and the office has not checked and closed it yet.
 */
export type RepairStatus = 'new' | 'scheduled' | 'review' | 'done';

export type RepairType = 'water' | 'heat' | 'power' | 'appliance' | 'door' | 'shell' | 'other';

export interface Photo {
  id: string;
  url: string;
  on: Day;
  /** Taken after the work, to show that it is finished. */
  after: boolean;
  /** Shows what the material cost. Kept apart from the photos of the work, in a repair's `receipts`. */
  receipt?: boolean;
}

export interface Note {
  id: string;
  on: Day;
  text: string;
  /** The name of who wrote it. */
  by: string;
}

/** Work that did not fix it, or that was done before the repair was opened again. */
export interface Visit {
  on: Day;
  worker: string;
  workDone: string;
  cost: number | null;
  hours: number | null;
  /** What was still wrong afterwards. */
  why: string;
}

export interface Repair {
  id: string;
  number: number;
  buildingId: string;
  /** null means the repair is for the whole building. */
  unitId: string | null;
  title: string;
  details: string;
  urgent: boolean;
  /** Set by the office. Empty or left out means it is guessed from the title. */
  type?: RepairType | '';
  status: RepairStatus;
  worker: string;
  workerPhone?: string;
  /** When the worker was sent the job. */
  toldOn?: Day | null;
  /** The newest message that StateWide itself sent this worker about the job. Null when it sent none. Not for managers. */
  sent?: { by: 'text' | 'email'; state: SentMessage['state']; why: string } | null;
  /** When the person who picks the workers put this job away. It stays open, and the office sees it. Managers don't. */
  putAwayOn?: Day | null;
  scheduledOn: Day | null;
  reportedOn: Day;
  doneOn: Day | null;
  workDone: string;
  /** Dollars spent on material. */
  cost: number | null;
  hours?: number | null;
  /** The day the worker reported it finished. It is closed later, after the weekly check. */
  finishedOn?: Day | null;
  /** What the building manager answered to "Is it fixed?". */
  managerSays?: '' | 'yes' | 'no';
  reportedBy: string;
  /** Who in the office took on this urgent request. Empty until someone did. */
  seenBy?: string;
  /** Why the worker could not finish yet. Empty or left out otherwise. */
  stuck?: string;
  /** Why it is still open after it was reported finished. Empty otherwise. */
  sentBack: string;
  /** Who in the office closed it. Empty while it is open. */
  approvedBy: string;
  /** Earlier tries, oldest first. `cost` and `hours` are only the latest one's. costOf() in lib/logic.ts adds them up. */
  earlier?: Visit[];
  /** Who lived in the apartment when it was sent in. Office only, and empty when that is not known. */
  tenant?: string;
  photos: Photo[];
  /** Photos of receipts. Office only, and left out when there are none. */
  receipts?: Photo[];
  notes: Note[];
}

export interface PolicyFile {
  id: string;
  name: string;
  /** A data URL until it is saved, then an address only the office can open. PDF or image, up to 10 MB. */
  url: string;
  on: Day;
}

/** One thing a policy covers. Without an amount it is included in the policy, or, when not covered, ruled out by it. */
export interface CoverLine {
  name: string;
  amount: number | null;
  covered: boolean;
  /** Its own deductible, or how it pays, such as "Deductible $10,000. Replacement cost". */
  more?: string;
}

export interface Policy {
  id: string;
  buildingId: string;
  kind: string;
  company: string;
  policyNumber: string;
  contact: string;
  premium: number | null;
  /** The most the policy pays out. */
  limit: number | null;
  deductible: number | null;
  startsOn: Day;
  endsOn: Day;
  /** Set once a newer policy takes over, so this one stops raising alerts. */
  renewedById: string | null;
  /** The office asked for the renewal. Warnings say so, and go on. */
  renewalStartedOn: Day | null;
  /** Ended on purpose, with no renewal to come. Warnings stop. */
  closedOn: Day | null;
  /** Whose name the policy is in, as the paper has it. */
  insured?: string;
  /** The bank that has to be told about changes. */
  lender?: string;
  covers?: CoverLine[];
  /** Fine print worth knowing, one sentence each. */
  caveats?: string[];
  notes: string;
  files: PolicyFile[];
}

/** Someone who gets the insurance updates. */
export interface UpdatePerson {
  id: string;
  name: string;
  email: string;
  phone: string;
  by: 'email' | 'text' | 'both';
}

/** When the office is warned that a policy ends, and who gets the warning. */
export interface InsuranceUpdates {
  /** Days before a policy ends at which a warning goes out. */
  before: number[];
  people: UpdatePerson[];
}

export interface Reminder {
  id: string;
  buildingId: string;
  title: string;
  dueOn: Day;
  /** null means it happens once. */
  everyMonths: number | null;
  doneOn: Day[];
  closed: boolean;
}

export interface Data {
  managers: Manager[];
  dispatchers?: Dispatcher[];
  workers?: Worker[];
  buildings: Building[];
  units: Unit[];
  repairs: Repair[];
  policies: Policy[];
  reminders: Reminder[];
  /** Left out for everyone outside the office. */
  markKinds?: MarkKind[];
  /** Whether StateWide can send by itself, and how many insurance warnings did not get through. Left out for managers. */
  sending?: { text: boolean; email: boolean; failed: number };
  /** Left out until the office has chosen, and for everyone outside the office. */
  updates?: InsuranceUpdates;
}

/** A message that StateWide sent by itself. */
export interface SentMessage {
  id: string;
  channel: 'text' | 'email';
  about: 'job' | 'policy' | 'test';
  repairId: string | null;
  name: string;
  /** The phone number or email address. */
  address: string;
  subject: string;
  /** 'sent' means that the service took it. Only texts also become 'delivered'. */
  state: 'sending' | 'sent' | 'delivered' | 'failed';
  /** Why it failed, in words to show. */
  why: string;
  /** The exact moment, as an ISO time. */
  at: string;
  /** Empty when StateWide sent it without anyone asking. */
  by: string;
}

/** The number or address that StateWide sends from. */
export interface SendingAccount {
  provider: 'quo' | 'twilio' | 'google' | 'smtp' | 'practice';
  from: string;
  by: string;
  on: string;
  /** False when its key can't be read any more, such as after moving to a new server. */
  works: boolean;
}

export interface SendingPage {
  text: SendingAccount | null;
  email: SendingAccount | null;
  /** Offers a service that sends nothing. */
  practice: boolean;
  /** Newest first. */
  messages: SentMessage[];
}

/** A file from Yardi that the office looks over before anything in it is saved. */
export interface ImportFile {
  id: string;
  name: string;
  /** The exact moment, as an ISO time. */
  receivedAt: string;
  sentBy: string;
  /** 'expired' means nobody decided within 30 days, and the file was wiped. */
  status: 'waiting' | 'approved' | 'dismissed' | 'expired';
  decidedBy: string;
  /** How many changes were saved. */
  saved: number;
  /** Why a file from an automatic sender was left for the office, in words to show. Empty otherwise. */
  held: string;
}

export type ImportField = 'property' | 'building' | 'address' | 'unit' | 'tenant' | 'phone' | 'rent' | 'leaseEndsOn';

/** Which column of the file holds what, counted from 0. Only unit is always needed. */
export type ImportColumns = Partial<Record<ImportField, number>>;

export interface ImportChange {
  id: string;
  /** 'missing' is only for information: an apartment that StateWide has and the file has not. It can't be approved. */
  kind: 'building' | 'unit' | 'changed' | 'missing';
  buildingName: string;
  /** The apartment, or empty for a building. */
  label: string;
  /** What would change. For a new building or apartment, `from` is empty. Dates are 'YYYY-MM-DD'. */
  fields: { field: 'address' | 'apartments' | 'tenant' | 'phone' | 'rent' | 'leaseEndsOn'; from: string; to: string }[];
  /** The day someone typed in something newer than this file. Leave it out unless the person ticks it. */
  byHand?: Day;
}

export interface ImportReview {
  file: ImportFile;
  /** The first rows of the file, to pick the columns by. */
  rows: string[][];
  /** Which of those rows holds the headings, counted from 0. */
  headingRow: number;
  columns: ImportColumns;
  /** The property code for the whole file, when no column has it. */
  property: string;
  /** The file names each building on a row of its own, so nobody has to say where its code is. */
  titled: boolean;
  /** False until someone has confirmed the columns for this kind of report. There are no changes to show before that. */
  confirmed: boolean;
  changes: ImportChange[];
  /** Apartments that are the same in both. */
  same: number;
  /** The day the report is about, when it says so. */
  asOf: Day | null;
  /** The day of a newer report that is already saved, or null. This file would then bring back old tenants. */
  newerSaved: Day | null;
  /** Rows that could not be read in full, in words to show. */
  warnings: string[];
}

/** Lets a program on an office computer send files in, and nothing else. */
export interface SendKey {
  id: string;
  name: string;
  createdAt: string;
  lastUsed: string | null;
  /** Saves ordinary changes without anyone ticking them. Files that look wrong still wait for the office. */
  automatic: boolean;
  active: boolean;
}
