import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { Building, Data, Reminder } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today, yearOf } from '@/lib/dates';
import { t } from '@/lib/language';
import { addressLine, frontRows, getAlerts, getHistory, REMINDER_WARNING_DAYS, windowWidth } from '@/lib/logic';
import { AlertList } from '@/ui/bits';
import { BuildingInsurance } from '@/ui/BuildingInsurance';
import { Compare } from '@/ui/Compare';
import { CameFrom } from '@/ui/CameFrom';
import { BuildingName } from '@/ui/BuildingName';
import { Front, Key, Sky } from '@/ui/Facade';
import { BuildingForm, ReminderDoneForm, ReminderForm, RepairForm } from '@/ui/forms';
import { KindIcon } from '@/ui/kind';
import { UnitRows, rentOf, vacantIn } from '@/ui/UnitRows';
import { History } from '@/ui/History';

type Open =
  | { what: 'building' | 'past' }
  | { what: 'reminder'; reminder?: Reminder }
  | { what: 'done'; reminder: Reminder }
  | null;

/** Up to this width in pixels, the building stands next to its name. */
const BESIDE = 410;

export function BuildingPage({ data, building: b, tab }: { data: Data; building: Building; tab: string }) {
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const manager = data.managers.find((m) => m.buildingIds.includes(b.id));
  const alerts = getAlerts(data).filter((a) => a.buildingId === b.id);
  const units = data.units.filter((u) => u.buildingId === b.id);
  const spent = getHistory(data, b.id).filter((i) => i.kind === 'repair' && yearOf(i.on) === yearOf(today())).reduce((s, i) => s + (i.cost ?? 0), 0);
  const reminders = data.reminders.filter((r) => r.buildingId === b.id && !r.closed).sort((x, y) => x.dueOn.localeCompare(y.dueOn));

  /** A large building takes the whole width, so all of it is seen at once. */
  const long = Math.max(0, ...frontRows(units).map((r) => r.length)) * (windowWidth(units) + 14) > BESIDE;

  return (
    <main>
      <section className={`scene inside ${tab ? 'slim' : long ? 'broad' : ''}`}>
        <Sky />
        <div className="about">
          <CameFrom data={data} href="home" label={t('All buildings')} />
          <h1><BuildingName building={b} stacked /></h1>
          {addressLine(b) && <p>{b.address}</p>}
          <p>{units.length ? `${plural(units.length, 'apartment')}, ${vacantIn(units)}` : t('No apartments yet')}{manager && <><br />{t('Manager: {name}', { name: manager.name })}</>}</p>
          <div className="acts">
            <button onClick={() => setOpen({ what: 'building' })}><Pencil /> {t(units.length ? 'Edit building' : 'Add its apartments')}</button>
          </div>
        </div>
        {/* The front is for the first tab. The others keep their content near the top. */}
        {!tab && <div className="stand"><Front data={data} building={b} /></div>}
      </section>
      {!tab && units.length > 0 && <Key data={data} units={units}>{t('Press a window to see that apartment.')} </Key>}
      <div className="column">
        <nav className="tabs" aria-label={b.name}>
          <a href={`#building-${b.id}`} aria-current={tab === '' ? 'page' : undefined}>{t('Overview')}</a>
          {units.length > 0 && <a href={`#building-${b.id}-apartments`} aria-current={tab === 'apartments' ? 'page' : undefined}>{t('Apartments')}</a>}
          <a href={`#building-${b.id}-insurance`} aria-current={tab === 'insurance' ? 'page' : undefined}>{t('Insurance and dates')}</a>
          <a href={`#building-${b.id}-compare`} aria-current={tab === 'compare' ? 'page' : undefined}>{t('Compare')}</a>
        </nav>

        {tab === 'apartments' ? <><p className="facts">{t('{money} in rent a month', { money: money(rentOf(units)) })}</p><Key data={data} units={units} /><UnitRows data={data} units={units} /></> : tab === 'compare' ? <Compare data={data} building={b} /> : tab !== 'insurance' ? (
          <>
            {b.notes && <p className="note">{b.notes}</p>}
            {alerts.length > 0 && <section className="todo"><h2>{t('What needs you')}</h2><AlertList alerts={alerts} /></section>}
            <div className="title">
              {spent > 0 ? <p>{t('{money} spent on repairs in {year}', { money: money(spent), year: yearOf(today()) })}</p> : <h2>{t('History')}</h2>}
              <button className="quiet" onClick={() => setOpen({ what: 'past' })}><Plus /> {t('Add a past repair')}</button>
            </div>
            <History data={data} buildingId={b.id} />
          </>
        ) : (
          <>
            <BuildingInsurance data={data} building={b} />

            <div className="title">
              <h2>{t('Dates to remember')}</h2>
              <button onClick={() => setOpen({ what: 'reminder' })}><Plus /> {t('Add date')}</button>
            </div>
            {reminders.length ? (
              <ul className="rows">
                {reminders.map((r) => {
                  const left = daysBetween(today(), r.dueOn);
                  return (
                    <li key={r.id}>
                      <div>
                        <KindIcon title={r.title} kind="date" hot={left < 0} />
                        <span className="grow">
                          <b>{r.title}</b>
                          <small>{r.doneOn.length ? t('Last done {day}', { day: showDay(r.doneOn[r.doneOn.length - 1]) }) : t('Not done yet')}</small>
                        </span>
                        <span className={`when ${left <= REMINDER_WARNING_DAYS ? 'near' : ''}`}><b>{showDay(r.dueOn)}</b><small>{relative(r.dueOn)}</small></span>
                        <span className="acts">
                          {left <= 60 && <button onClick={() => setOpen({ what: 'done', reminder: r })}>{t('Done')}</button>}
                          <button className="quiet" onClick={() => setOpen({ what: 'reminder', reminder: r })}>{t('Edit')}</button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="empty">{t('Nothing here yet. Add inspections, permits or yearly checks to be warned 30 days before.')}</p>}
          </>
        )}
      </div>

      {open?.what === 'building' && <BuildingForm data={data} building={b} onClose={close} />}
      {open?.what === 'past' && <RepairForm data={data} buildingId={b.id} history onClose={close} />}
      {open?.what === 'done' && <ReminderDoneForm reminder={open.reminder} onClose={close} />}
      {open?.what === 'reminder' && <ReminderForm buildingId={b.id} reminder={open.reminder} onClose={close} />}
    </main>
  );
}
