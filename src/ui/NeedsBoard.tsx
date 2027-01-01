import { useState } from 'react';
import { CalendarClock, ClipboardCheck, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import type { Data } from '@/data/types';
import { say, t } from '@/lib/language';
import { unitName, type Alert } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { BuildingName } from './BuildingName';
import { KindIcon } from './kind';

/** Longer columns fold, so one busy column doesn't make the page endless. */
const TALL = 6;
/** Nobody should press a button to see one or two more. */
const fits = (n: number) => n <= TALL + 2;

const isInsurance = (a: Alert) => a.id.startsWith('policy') || a.id.startsWith('uninsured');
const isRepair = (a: Alert) => a.id.startsWith('repair');
const isCheck = (a: Alert) => isRepair(a) && a.href === 'check';

const columns: { id: string; name: string; icon: LucideIcon; has: (a: Alert) => boolean }[] = [
  { id: 'repairs', name: say('Repairs'), icon: Wrench, has: (a) => isRepair(a) && !isCheck(a) },
  { id: 'check', name: say('Finished, to check'), icon: ClipboardCheck, has: isCheck },
  { id: 'insurance', name: say('Insurance'), icon: ShieldCheck, has: isInsurance },
  { id: 'dates', name: say('Leases and dates'), icon: CalendarClock, has: (a) => !isRepair(a) && !isInsurance(a) },
];

/** What needs the office, in a column for each kind of work. */
export function NeedsBoard({ data, alerts }: { data: Data; alerts: Alert[] }) {
  const [whole, setWhole] = useState<string[]>([]);
  return (
    <div className="needs-board">
      {columns.map(({ id, name, icon: Icon, has }) => {
        const list = alerts.filter(has);
        const all = whole.includes(id);
        return (
          <section key={id}>
            <h3><Icon aria-hidden /> {t(name)} <em>{list.length}</em></h3>
            {!list.length && <p>{t('Nothing here right now.')}</p>}
            <ul>
              {(all || fits(list.length) ? list : list.slice(0, TALL)).map((a) => {
                const building = data.buildings.find((b) => b.id === a.buildingId);
                const check = isCheck(a) ? data.repairs.find((r) => a.id === `repair-${r.id}`) : undefined;
                return (
                  <li key={a.id}>
                    <a href={`#${a.href}`} className={a.level === 'late' ? 'is-late' : ''}>
                      {isRepair(a) && <KindIcon title={check?.title ?? a.title} type={check?.type ?? a.type} />}
                      <span>
                        <b>{titleShown(check?.title ?? a.title)}</b>
                        <small>{check ? [unitName(data, check.unitId), check.worker].filter(Boolean).join(', ') : a.detail}</small>
                      </span>
                      {building && <small className="needs-where"><BuildingName building={building} /></small>}
                      {a.level === 'late' && <span className="tag urgent">{t('Now')}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
            {!fits(list.length) && <button className="quiet" onClick={() => setWhole(all ? whole.filter((x) => x !== id) : [...whole, id])}>{all ? t('Show fewer') : t('Show all {n}', { n: list.length })}</button>}
          </section>
        );
      })}
    </div>
  );
}
