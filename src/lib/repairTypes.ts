import type { Repair, RepairType } from '@/data/types';
import { say } from './language';

/** The kinds of repair the office sees as colors and icons. The order is fixed: neighbors stay easy to tell apart. */
export const REPAIR_TYPES = [
  { id: 'water', label: say('Water and drains') },
  { id: 'heat', label: say('Heating and gas') },
  { id: 'power', label: say('Lights and power') },
  { id: 'appliance', label: say('Appliances') },
  { id: 'door', label: say('Doors and windows') },
  { id: 'shell', label: say('Roof, walls and paint') },
  { id: 'other', label: say('Everything else') },
] as const satisfies { id: RepairType; label: string }[];

export type { RepairType };

/** For narrow places, such as table headings and totals. */
export const SHORT_TYPES: Record<RepairType, string> = { water: say('Water'), heat: say('Heat'), power: say('Power'), appliance: say('Appliances'), door: say('Doors'), shell: say('Walls, roof'), other: say('Other') };

/** First match wins, so the more telling words come first. */
const words: [RegExp, RepairType][] = [
  [/\b(roof|gutter|exterior)/i, 'shell'],
  [/\b(fridge|refrigerat|dishwasher|washer|washing machine|dryer|oven|appliance|microwave)/i, 'appliance'],
  [/\b(heat|boiler|furnace|stove|burner|radiator|smoke|fire)|\bgas\b|\bAC\b|\bair condition/i, 'heat'],
  [/\b(light|outlet|electric|power|breaker|spark|switch|wiring|fan\b)/i, 'power'],
  [/leak|\b(sink|drain|water|toilet|shower|pipe|sewer|faucet|plumb|drip|tub\b|bathtub)/i, 'water'],
  [/\b(door|lock|key|gate|garage|window|blind|screen|glass)/i, 'door'],
  [/\b(paint|wall|floor|carpet|tile|ceiling|plaster|building)/i, 'shell'],
  // Managers and workers may write in Spanish. No \b after a word, because it doesn't know accents.
  [/\b(refri|nevera|lavaplatos|lavadora|secadora|horno|microondas|aparato)/i, 'appliance'],
  [/\b(calefac|calent|estufa|quemador|humo|fuego|aire acond)/i, 'heat'],
  [/\b(luz|luces|foco|enchufe|tomacorriente|apag[oó]n|interruptor|ventilador|el[eé]ctric)/i, 'power'],
  [/\b(fuga|gotea|goteo|agua|drenaje|inodoro|excusado|regadera|ducha|lavabo|fregadero|tuber|tubo)/i, 'water'],
  [/\b(puerta|cerradura|llave|port[oó]n|cochera|ventana|persiana|vidrio)/i, 'door'],
  [/\b(techo|pared|piso|alfombra|azulejo|pintura)/i, 'shell'],
];

/** Read from the words in a title. */
export const guessType = (title: string): RepairType => words.find(([re]) => re.test(title))?.[1] ?? 'other';

/** What the office chose, or else a guess from the title. */
export const typeOf = (r: Pick<Repair, 'title' | 'type'>): RepairType => r.type || guessType(r.title);

/** Gives anything the color of a repair's kind: `<li className={`kind-card ${typeClass(r)}`}>`. */
export const typeClass = (r: { title: string; type?: RepairType | '' }) => `type-${typeOf(r)}`;
