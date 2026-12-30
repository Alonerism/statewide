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

export interface Unit {
  id: string;
  buildingId: string;
  label: string;
  tenant: string;
  phone: string;
  notes: string;
  rent: number | null;
  leaseEndsOn: Day | null;
}

/** A manager who looks after buildings and sends in requests. */
export interface Manager {
  id: string;
  name: string;
  buildingIds: string[];
}

export type Role = 'office' | 'manager';

/** Someone who can sign in. */
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** The buildings a manager looks after. The office sees all of them. */
  buildingIds: string[];
  /** False once the person may no longer sign in. */
  active: boolean;
}

/** 'review' means the work is finished and the office has not approved it yet. */
export type RepairStatus = 'new' | 'scheduled' | 'review' | 'done';

export interface Photo {
  id: string;
  url: string;
  on: Day;
  /** Taken after the work, to show that it is finished. */
  after: boolean;
}

export interface Note {
  id: string;
  on: Day;
  text: string;
  /** The name of who wrote it. */
  by: string;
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
  status: RepairStatus;
  worker: string;
  scheduledOn: Day | null;
  reportedOn: Day;
  doneOn: Day | null;
  workDone: string;
  cost: number | null;
  reportedBy: string;
  /** Why the office did not accept the work yet. Empty when it was not sent back. */
  sentBack: string;
  /** Who in the office marked it done. Empty while it is open. */
  approvedBy: string;
  photos: Photo[];
  notes: Note[];
}

export interface PolicyFile {
  id: string;
  name: string;
  /** A data URL until it is saved, then an address only the office can open. PDF or image, up to 10 MB. */
  url: string;
  on: Day;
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
  notes: string;
  files: PolicyFile[];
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
  buildings: Building[];
  units: Unit[];
  repairs: Repair[];
  policies: Policy[];
  reminders: Reminder[];
}
