import { CalendarCheck, DoorOpen, Droplets, Flame, House, Lightbulb, Refrigerator, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import { typeClass, typeOf, type RepairType } from '@/lib/repairTypes';

export const typeIcons: Record<RepairType, LucideIcon> = {
  water: Droplets, heat: Flame, power: Lightbulb, appliance: Refrigerator, door: DoorOpen, shell: House, other: Wrench,
};

/** A round picture of what the row is about, from the type the office chose or else its title. */
export function KindIcon({ title, type, kind, hot = false }: { title: string; type?: RepairType | ''; kind?: 'insurance' | 'date'; hot?: boolean }) {
  const Icon = kind === 'insurance' ? ShieldCheck : kind === 'date' ? CalendarCheck : typeIcons[typeOf({ title, type })];
  return <span className={`kind ${hot ? 'hot' : kind ? '' : `kind-colored ${typeClass({ title, type })}`}`} aria-hidden><Icon /></span>;
}
