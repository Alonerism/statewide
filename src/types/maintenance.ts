export type TicketStatus = 'open' | 'in-progress' | 'closed';

export type UserRole = 'property-manager' | 'back-office';

export interface Property {
  id: string;
  code: string;
  address: string;
}

export interface MaintenanceRequest {
  id: string;
  propertyId: string;
  propertyCode: string;
  propertyAddress: string;
  unit: string;
  reporterName: string;
  phoneHome?: string;
  phoneWork?: string;
  issueType: string;
  isStarredIssue: boolean;
  bestTimeForRepairs: string;
  description: string;
  status: TicketStatus;
  createdAt: Date;
  updatedAt: Date;
  // Back office fields
  workDone?: string;
  timeSpent?: string;
  dateCompleted?: Date;
  unableReason?: string;
  assignedTo?: string;
}

export interface IssueType {
  id: string;
  name: string;
  starred: boolean;
}

export const ISSUE_TYPES: IssueType[] = [
  { id: '1', name: 'Plumbing - Leak', starred: true },
  { id: '2', name: 'HVAC - No Heat', starred: true },
  { id: '3', name: 'Electrical - Power Outage', starred: true },
  { id: '4', name: 'Appliance - Refrigerator', starred: false },
  { id: '5', name: 'Appliance - Stove/Oven', starred: false },
  { id: '6', name: 'Appliance - Dishwasher', starred: false },
  { id: '7', name: 'Doors/Locks', starred: false },
  { id: '8', name: 'Flooring', starred: false },
  { id: '9', name: 'HVAC - No Cooling', starred: false },
  { id: '10', name: 'Pest Control', starred: false },
  { id: '11', name: 'Plumbing - Clogged Drain', starred: false },
  { id: '12', name: 'Plumbing - Toilet', starred: false },
  { id: '13', name: 'Roof/Ceiling', starred: false },
  { id: '14', name: 'Windows', starred: false },
  { id: '15', name: 'Other', starred: false },
];

export const MOCK_PROPERTIES: Property[] = [
  { id: '1', code: '670', address: '123 Main St' },
  { id: '2', code: '671', address: '456 Oak Avenue' },
  { id: '3', code: '672', address: '789 Pine Road' },
  { id: '4', code: '673', address: '321 Elm Street' },
  { id: '5', code: '674', address: '555 Cedar Lane' },
  { id: '6', code: '675', address: '888 Maple Drive' },
  { id: '7', code: '676', address: '999 Birch Court' },
  { id: '8', code: '677', address: '111 Willow Way' },
];

export const MOCK_TICKETS: MaintenanceRequest[] = [
  {
    id: '1',
    propertyId: '1',
    propertyCode: '670',
    propertyAddress: '123 Main St',
    unit: '2A',
    reporterName: 'John Smith',
    phoneHome: '555-0101',
    phoneWork: '555-0102',
    issueType: 'Plumbing - Leak',
    isStarredIssue: true,
    bestTimeForRepairs: 'Morning (8am-12pm)',
    description: 'Water leaking from under the kitchen sink. Started yesterday evening and is getting worse. There is now a small puddle forming on the floor.',
    status: 'open',
    createdAt: new Date('2024-01-28T09:00:00'),
    updatedAt: new Date('2024-01-28T09:00:00'),
  },
  {
    id: '2',
    propertyId: '2',
    propertyCode: '671',
    propertyAddress: '456 Oak Avenue',
    unit: '5B',
    reporterName: 'Sarah Johnson',
    phoneHome: '555-0201',
    issueType: 'HVAC - No Heat',
    isStarredIssue: true,
    bestTimeForRepairs: 'Afternoon (12pm-5pm)',
    description: 'Heater stopped working completely. Temperature inside is dropping. Tenant has elderly parent living with them.',
    status: 'in-progress',
    createdAt: new Date('2024-01-27T14:30:00'),
    updatedAt: new Date('2024-01-28T08:00:00'),
    assignedTo: 'Mike Thompson',
  },
  {
    id: '3',
    propertyId: '3',
    propertyCode: '672',
    propertyAddress: '789 Pine Road',
    unit: '1C',
    reporterName: 'Robert Davis',
    phoneWork: '555-0301',
    issueType: 'Appliance - Refrigerator',
    isStarredIssue: false,
    bestTimeForRepairs: 'Evening (5pm-8pm)',
    description: 'Refrigerator is making loud humming noise and not cooling properly. Food is starting to spoil.',
    status: 'closed',
    createdAt: new Date('2024-01-25T11:00:00'),
    updatedAt: new Date('2024-01-27T16:00:00'),
    workDone: 'Replaced compressor motor and recharged refrigerant',
    timeSpent: '2.5 hours',
    dateCompleted: new Date('2024-01-27T16:00:00'),
    assignedTo: 'Dave Wilson',
  },
  {
    id: '4',
    propertyId: '4',
    propertyCode: '673',
    propertyAddress: '321 Elm Street',
    unit: '3D',
    reporterName: 'Emily Brown',
    phoneHome: '555-0401',
    phoneWork: '555-0402',
    issueType: 'Doors/Locks',
    isStarredIssue: false,
    bestTimeForRepairs: 'Morning (8am-12pm)',
    description: 'Front door lock is sticking and difficult to turn. Worried about security.',
    status: 'open',
    createdAt: new Date('2024-01-28T07:30:00'),
    updatedAt: new Date('2024-01-28T07:30:00'),
  },
  {
    id: '5',
    propertyId: '5',
    propertyCode: '674',
    propertyAddress: '555 Cedar Lane',
    unit: '4A',
    reporterName: 'Michael Chen',
    phoneHome: '555-0501',
    issueType: 'Electrical - Power Outage',
    isStarredIssue: true,
    bestTimeForRepairs: 'Any time - Urgent',
    description: 'Half of the apartment has no power. Checked breaker box but cannot identify the issue.',
    status: 'in-progress',
    createdAt: new Date('2024-01-28T06:00:00'),
    updatedAt: new Date('2024-01-28T07:00:00'),
    assignedTo: 'Tom Electric',
  },
];
