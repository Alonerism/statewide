import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { finishReminder } from '@/data/store';
import type { Building, Data, Policy, Reminder } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today, yearOf } from '@/lib/dates';
import { getAlerts, getHistory, previousPolicy, REMINDER_WARNING_DAYS } from '@/lib/logic';
import { AlertList, Back } from '@/ui/bits';
import { Facade, Sky } from '@/ui/Facade';
import { BuildingForm, PolicyForm, ReminderForm } from '@/ui/forms';
import { KindIcon } from '@/ui/kind';
import { History } from '@/ui/History';
import { PolicyRow } from '@/ui/PolicyRow';

type Open =
  | { what: 'building' }
  | { what: 'policy'; policy?: Policy; renew?: Policy }
  | { what: 'reminder'; reminder?: Reminder }
  | null;

export function BuildingPage({ data, building: b, tab }: { data: Data; building: Building; tab: string }) {
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const manager = data.managers.find((m) => m.buildingIds.includes(b.id));
  const alerts = getAlerts(data).filter((a) => a.buildingId === b.id);
  const units = data.units.filter((u) => u.buildingId === b.id);
  const spent = getHistory(data, b.id).filter((i) => i.kind === 'repair' && yearOf(i.on) === yearOf(today())).reduce((s, i) => s + (i.cost ?? 0), 0);
  const policies = data.policies.filter((p) => p.buildingId === b.id && !p.renewedById).sort((x, y) => x.endsOn.localeCompare(y.endsOn));
  const reminders = data.reminders.filter((r) => r.buildingId === b.id && !r.closed).sort((x, y) => x.dueOn.localeCompare(y.dueOn));

  return (
    <main>
      <section className="scene inside">
        <Sky />
        <div className="about">
          <Back href="home">All buildings</Back>
          <h1>{b.name}</h1>
          <p>{b.address}</p>
          <p>{plural(units.length, 'apartment')}, {units.filter((u) => !u.tenant).length} vacant{manager && <><br />Manager: {manager.name}</>}</p>
          <div className="acts">
            <button onClick={() => setOpen({ what: 'building' })}><Pencil /> Edit building</button>
          </div>
        </div>
        <div className="stand">
          <Facade data={data} building={b} links />
        </div>
      </section>
      <p className="legend">Pick a window to open that apartment. <span><i className="open" /> open repair</span> <span><i className="urgent" /> urgent</span></p>
      <div className="column">
        {b.notes && <p className="note">{b.notes}</p>}
        {alerts.length > 0 && <><h2>What needs you</h2><AlertList alerts={alerts} /></>}

        <nav className="tabs" aria-label={b.name}>
          <a href={`#building-${b.id}`} aria-current={tab !== 'insurance' ? 'page' : undefined}>History</a>
          <a href={`#building-${b.id}-insurance`} aria-current={tab === 'insurance' ? 'page' : undefined}>Insurance and dates</a>
        </nav>

        {tab !== 'insurance' ? (
          <>
            <p className="facts">{money(spent)} spent on repairs in {yearOf(today())}.</p>
            <History data={data} buildingId={b.id} />
          </>
        ) : (
          <>
            <div className="title">
              <h2>Insurance</h2>
              <button onClick={() => setOpen({ what: 'policy' })}><Plus /> Add policy</button>
            </div>
            {policies.length ? (
              <ul className="rows">
                {policies.map((p) => (
                  <PolicyRow key={p.id} policy={p} before={previousPolicy(data, p)} onRenew={() => setOpen({ what: 'policy', renew: p })} onEdit={() => setOpen({ what: 'policy', policy: p })} />
                ))}
              </ul>
            ) : <p className="empty">No policy on file. Add one and StateWide will warn you 60 days before it ends.</p>}

            <div className="title">
              <h2>Dates to remember</h2>
              <button onClick={() => setOpen({ what: 'reminder' })}><Plus /> Add date</button>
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
                          <small>{r.doneOn.length ? `Last done ${showDay(r.doneOn[r.doneOn.length - 1])}` : 'Not done yet'}</small>
                        </span>
                        <span className={`when ${left <= REMINDER_WARNING_DAYS ? 'near' : ''}`}><b>{showDay(r.dueOn)}</b><small>{relative(r.dueOn)}</small></span>
                        <span className="acts">
                          <button onClick={() => finishReminder(r)}>Done</button>
                          <button className="quiet" onClick={() => setOpen({ what: 'reminder', reminder: r })}>Edit</button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="empty">Nothing here yet. Add inspections, permits or yearly checks to be warned 30 days before.</p>}
          </>
        )}
      </div>

      {open?.what === 'building' && <BuildingForm data={data} building={b} onClose={close} />}
      {open?.what === 'policy' && <PolicyForm buildingId={b.id} policy={open.policy} renew={open.renew} onClose={close} />}
      {open?.what === 'reminder' && <ReminderForm buildingId={b.id} reminder={open.reminder} onClose={close} />}
    </main>
  );
}
