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
}

export type RepairStatus = 'new' | 'scheduled' | 'done';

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
  notes: Note[];
}

export interface Policy {
  id: string;
  buildingId: string;
  kind: string;
  company: string;
  policyNumber: string;
  contact: string;
  premium: number | null;
  startsOn: Day;
  endsOn: Day;
  /** Set once a newer policy takes over, so this one stops raising alerts. */
  renewedById: string | null;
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
  buildings: Building[];
  units: Unit[];
  repairs: Repair[];
  policies: Policy[];
  reminders: Reminder[];
}
