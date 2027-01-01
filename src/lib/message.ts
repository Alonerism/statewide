import type { Data, Repair } from '@/data/types';
import { showDay } from './dates';
import { t } from './language';
import { addressLine, unitName } from './logic';
import { titleShown } from './problems';

/** Everything a worker needs in one text. */
export function messageFor(data: Data, r: Repair, link: string): string {
  const building = data.buildings.find((b) => b.id === r.buildingId)!;
  const unit = data.units.find((u) => u.id === r.unitId);
  return [
    `${r.urgent ? `${t('URGENT')}: ` : ''}${titleShown(r.title)}`,
    [building.name, addressLine(building), unitName(data, r.unitId)].filter(Boolean).join(', '),
    r.details,
    r.sentBack && t('Still wrong: {why}', { why: r.sentBack }),
    r.scheduledOn && t('Visit: {day}', { day: showDay(r.scheduledOn) }),
    unit?.tenant && t('Tenant: {name}', { name: [unit.tenant, unit.phone].filter(Boolean).join(', ') }),
    t('Open this to see the job and report back, with photos if you can (también en español): {link}', { link }),
  ].filter(Boolean).join('\n');
}
