import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { finishReminder } from '@/data/store';
import type { Building, Data, Policy, Reminder } from '@/data/types';
import { daysBetween, money, plural, relative, showDay, today, yearOf } from '@/lib/dates';
import { getAlerts, getHistory, previousPolicy, REMINDER_WARNING_DAYS } from '@/lib/logic';
import { AlertList, Back } from '@/ui/bits';
import { Facade } from '@/ui/Facade';
import { BuildingForm, PolicyForm, ReminderForm, RepairForm } from '@/ui/forms';
import { History } from '@/ui/History';
import { PolicyRow } from '@/ui/PolicyRow';

type Open =
  | { what: 'building' | 'repair' }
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
    <main className="split">
      <aside className="front">
        <Back href="home">All buildings</Back>
        <Facade data={data} building={b} links />
        <p className="legend">Pick a window to open that apartment. <span><i className="window open" /> open repair</span> <span><i className="window urgent" /> urgent</span></p>
      </aside>
      <section>
        <div className="title">
          <h1>{b.name}</h1>
          <button className="primary" onClick={() => setOpen({ what: 'repair' })}><Plus /> New repair</button>
        </div>
        <p className="facts">
          {b.address}. {plural(units.length, 'apartment')}, {units.filter((u) => !u.tenant).length} vacant. {money(spent)} on repairs in {yearOf(today())}.
          <button className="quiet" onClick={() => setOpen({ what: 'building' })}><Pencil /> Edit</button>
        </p>
        {manager && <p className="facts">Manager: {manager.name}</p>}
        {b.notes && <p className="note">{b.notes}</p>}
        {alerts.length > 0 && <AlertList alerts={alerts} />}

        <nav className="tabs" aria-label={b.name}>
          <a href={`#building-${b.id}`} aria-current={tab !== 'insurance' ? 'page' : undefined}>History</a>
          <a href={`#building-${b.id}-insurance`} aria-current={tab === 'insurance' ? 'page' : undefined}>Insurance and dates</a>
        </nav>

        {tab !== 'insurance' ? (
          <History data={data} buildingId={b.id} />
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
                        <span className={`dot ${left < 0 ? 'late' : left <= REMINDER_WARNING_DAYS ? 'soon' : 'ok'}`} />
                        <span className="grow">
                          <b>{r.title}</b>
                          <small>{r.doneOn.length ? `Last done ${showDay(r.doneOn[r.doneOn.length - 1])}` : 'Not done yet'}</small>
                        </span>
                        <span className="when"><b>{showDay(r.dueOn)}</b><small>{relative(r.dueOn)}</small></span>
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
      </section>

      {open?.what === 'building' && <BuildingForm data={data} building={b} onClose={close} />}
      {open?.what === 'repair' && <RepairForm data={data} buildingId={b.id} onClose={close} />}
      {open?.what === 'policy' && <PolicyForm buildingId={b.id} policy={open.policy} renew={open.renew} onClose={close} />}
      {open?.what === 'reminder' && <ReminderForm buildingId={b.id} reminder={open.reminder} onClose={close} />}
    </main>
  );
}
