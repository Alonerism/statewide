import type { Data } from '@/data/types';
import { money, plural } from '@/lib/dates';
import { say, t } from '@/lib/language';
import { byName, leaseEnding, unitLight } from '@/lib/logic';
import { colorOf, kindsUsed } from '@/lib/marks';
import { Key } from '@/ui/Facade';
import { UnitRows, rentOf, vacantIn } from '@/ui/UnitRows';

const filters = [['', say('All')], ['vacant', say('Vacant#many')], ['repairs', say('Repairs')], ['ending', say('Lease ending soon')], ['marked', say('Marked')]];

export function Apartments({ data, filter, kind }: { data: Data; filter: string; kind: string }) {
  const kinds = kindsUsed(data, data.units);
  const units = data.units.filter((u) => (filter === 'vacant' ? !u.tenant : filter === 'repairs' ? unitLight(data, u.id) !== 'off' : filter === 'ending' ? leaseEnding(u) : filter === 'marked' ? u.marks?.some((m) => !kind || m.kindId === kind) : true));
  return (
    <main className="column">
      <h1>{t('Apartments')}</h1>
      <p className="facts">{plural(units.length, 'apartment')}{filter !== 'vacant' && `, ${vacantIn(units)}, ${t('{money} in rent a month', { money: money(rentOf(units)) })}`}.</p>
      <nav className="chips links states" aria-label={t('Show')}>
        {filters.map(([id, label]) => <a key={id} href={`#apartments${id && `-${id}`}`} aria-current={filter === id ? 'page' : undefined}>{t(label)}</a>)}
      </nav>
      {filter === 'marked' && kinds.length > 1 && (
        <nav className="chips links kinds" aria-label={t('Which mark')}>
          {kinds.map((k) => <a key={k.id} href={kind === k.id ? '#apartments-marked' : `#apartments-marked-${k.id}`} aria-current={kind === k.id ? 'page' : undefined}><i className="dot" style={{ background: colorOf(k).fill }} aria-hidden />{t(k.name)}</a>)}
        </nav>
      )}
      {units.length > 0 && <Key data={data} units={filter === 'marked' ? [] : units} />}
      {!units.length && <p className="empty">{filter === 'marked' ? t('No apartment is marked. Open one to mark it.') : t('None right now.')}</p>}
      {[...data.buildings].sort(byName).map((b) => {
        const mine = units.filter((u) => u.buildingId === b.id);
        if (!mine.length) return null;
        const vacant = mine.filter((u) => !u.tenant).length;
        const list = <UnitRows data={data} units={mine} />;
        const broken = mine.filter((u) => unitLight(data, u.id) !== 'off');
        const urgent = broken.some((u) => unitLight(data, u.id) === 'urgent');
        // Hundreds of apartments start folded, one line for each building.
        return units.length > 80 ? (
          <details className="fold" key={b.id}>
            <summary><span className="place"><b>{b.name}</b><small>{plural(mine.length, 'apartment')}</small>{filter !== 'vacant' && vacant > 0 && <span className="vacant">{vacantIn(mine)}</span>}{broken.length > 0 && <span className={`tag ${urgent ? 'urgent' : 'repair'}`}>{broken.length === 1 ? t('1 with an open repair') : t('{n} with open repairs', { n: broken.length })}</span>}</span>{filter !== 'vacant' && <span className="num">{money(rentOf(mine))}</span>}</summary>
            {list}
          </details>
        ) : (
          <section className="year" key={b.id}><h3>{b.name}<small>{mine.length}</small></h3>{list}</section>
        );
      })}
    </main>
  );
}
