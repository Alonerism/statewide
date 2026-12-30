import { CalendarCheck, DoorOpen, Droplets, Flame, House, Lightbulb, Refrigerator, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import { typeOf, type RepairType } from '@/lib/repairTypes';

export const typeIcons: Record<RepairType, LucideIcon> = {
  water: Droplets, heat: Flame, power: Lightbulb, appliance: Refrigerator, door: DoorOpen, shell: House, other: Wrench,
};

/** A round picture of what the row is about, guessed from its title. */
export function KindIcon({ title, kind, hot = false }: { title: string; kind?: 'insurance' | 'date'; hot?: boolean }) {
  const Icon = kind === 'insurance' ? ShieldCheck : kind === 'date' ? CalendarCheck : typeIcons[typeOf(title)];
  return <span className={`kind ${hot ? 'hot' : ''}`} aria-hidden><Icon /></span>;
}
