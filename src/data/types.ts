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
  /** Why the office rejected finished work. Empty once the work is finished again. */
  sentBack: string;
  photos: Photo[];
  notes: Note[];
}

/** A PDF or picture of the policy papers. */
export interface PolicyFile {
  id: string;
  name: string;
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
  /** Set when the office asked for the renewal. Warnings say so, and keep coming. */
  renewalStartedOn: Day | null;
  /** Set when the policy is no longer needed, which stops its warnings. */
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
