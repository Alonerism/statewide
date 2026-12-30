import { AppWindow, Bug, CalendarCheck, DoorOpen, Droplets, Flame, House, Lightbulb, PaintRoller, Refrigerator, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';

/** First match wins, so the more telling words come first. */
const kinds: [RegExp, LucideIcon][] = [
  [/heat|boiler|furnace|stove|burner|gas\b|smoke|fire/i, Flame],
  [/light|outlet|electric|power|breaker|spark|switch/i, Lightbulb],
  [/fridge|refrigerator|dishwasher|washer|dryer|oven|appliance|microwave/i, Refrigerator],
  [/leak|sink|drain|water|toilet|shower|pipe|sewer|faucet|plumb|drip|tub/i, Droplets],
  [/door|lock|key|gate|garage/i, DoorOpen],
  [/window|blind|screen|glass/i, AppWindow],
  [/paint|wall|floor|carpet|tile|ceiling/i, PaintRoller],
  [/roof|gutter|exterior|building/i, House],
  [/pest|roach|mice|mouse|bug|ants?\b|rat/i, Bug],
];

/** A round picture of what the row is about, guessed from its title. */
export function KindIcon({ title, kind, hot = false }: { title: string; kind?: 'insurance' | 'date'; hot?: boolean }) {
  const Icon = kind === 'insurance' ? ShieldCheck : kind === 'date' ? CalendarCheck : kinds.find(([re]) => re.test(title))?.[1] ?? Wrench;
  return <span className={`kind ${hot ? 'hot' : ''}`} aria-hidden><Icon /></span>;
}
