import type { Repair, RepairType } from '@/data/types';

/** The kinds of repair the office sees as colors and icons. The order is fixed: neighbors stay easy to tell apart. */
export const REPAIR_TYPES = [
  { id: 'water', label: 'Water and drains' },
  { id: 'heat', label: 'Heating and gas' },
  { id: 'power', label: 'Lights and power' },
  { id: 'appliance', label: 'Appliances' },
  { id: 'door', label: 'Doors and windows' },
  { id: 'shell', label: 'Roof, walls and paint' },
  { id: 'other', label: 'Everything else' },
] as const satisfies { id: RepairType; label: string }[];

export type { RepairType };

/** First match wins, so the more telling words come first. */
const words: [RegExp, RepairType][] = [
  [/\b(roof|gutter|exterior)/i, 'shell'],
  [/\b(fridge|refrigerat|dishwasher|washer|washing machine|dryer|oven|appliance|microwave)/i, 'appliance'],
  [/\b(heat|boiler|furnace|stove|burner|radiator|smoke|fire)|\bgas\b|\bAC\b|\bair condition/i, 'heat'],
  [/\b(light|outlet|electric|power|breaker|spark|switch|wiring|fan\b)/i, 'power'],
  [/leak|\b(sink|drain|water|toilet|shower|pipe|sewer|faucet|plumb|drip|tub\b|bathtub)/i, 'water'],
  [/\b(door|lock|key|gate|garage|window|blind|screen|glass)/i, 'door'],
  [/\b(paint|wall|floor|carpet|tile|ceiling|plaster|building)/i, 'shell'],
];

/** Read from the words in a title. */
export const guessType = (title: string): RepairType => words.find(([re]) => re.test(title))?.[1] ?? 'other';

/** What the office chose, or else a guess from the title. */
export const typeOf = (r: Pick<Repair, 'title' | 'type'>): RepairType => r.type || guessType(r.title);
