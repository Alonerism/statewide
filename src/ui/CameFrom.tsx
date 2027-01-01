import type { Data } from '@/data/types';
import { t } from '@/lib/language';
import { codeName } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { cameFrom, linkTo } from '@/lib/route';
import { Back } from './bits';

const pages: Record<string, () => string> = {
  home: () => t('Home'), repairs: () => t('Open repairs'), 'repairs-workers': () => t('Workers'), 'repairs-calendar': () => t('Calendar'), 'repairs-closed': () => t('Closed repairs'),
  check: () => t('Weekly check'), apartments: () => t('Apartments'), insurance: () => t('Insurance'), review: () => t('Review'), find: () => t('Repairs found'), workers: () => t('Workers'),
};

/** What a page is called on a way back to it. Null when it can't be named. */
export function pageName(data: Data, route: string): string | null {
  const path = route.split('?')[0];
  const [page, id] = path.split('-');
  if (page === 'building') return codeName(data.buildings.find((b) => b.id === id)) || null;
  if (page === 'unit') {
    const unit = data.units.find((u) => u.id === path.slice(5).replace(/-compare$/, ''));
    const building = data.buildings.find((b) => b.id === unit?.buildingId);
    return unit && building ? t('{building}, apt {label}', { building: codeName(building), label: unit.label }) : null;
  }
  if (page === 'repair') {
    const repair = data.repairs.find((r) => r.id === id);
    return repair ? titleShown(repair.title) : null;
  }
  return (pages[path] ?? pages[page])?.() ?? null;
}

/** Back to the page that led here, as it was left. It says so, because that can be another building than the one on this page. Someone who opened this page directly goes to `href`. */
export function CameFrom({ data, href, label }: { data: Data; href: string; label: string }) {
  const from = cameFrom();
  const name = from && pageName(data, from);
  return name ? <Back href={linkTo(from).slice(1)}>{t('Back to {name}', { name })}</Back> : <Back href={href}>{label}</Back>;
}
