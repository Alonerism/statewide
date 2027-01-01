import { useState } from 'react';
import { BellRing, CalendarDays, LayoutGrid, Plus, UsersRound } from 'lucide-react';
import type { Data } from '@/data/types';
import { money, plural } from '@/lib/dates';
import { currentPolicies, levelOf, missingKinds } from '@/lib/insurance';
import { AgentBoard, BuildingGrid, EndCalendar, PolicyDialog } from '@/ui/InsuranceViews';
import { PolicyForm, type PolicyTask } from '@/ui/PolicyForm';
import { UpdatesForm, updatesLine } from '@/ui/Updates';
import { t } from '@/lib/language';

export function Insurance({ data, view }: { data: Data; view: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ task: PolicyTask; buildingId?: string } | null>(null);
  const [updating, setUpdating] = useState(false);
  const current = currentPolicies(data);
  const count = (level: string) => current.filter((p) => levelOf(p) === level).length;
  const [onlyNeeds, setOnlyNeeds] = useState(false);
  const missing = data.buildings.reduce((n, b) => n + missingKinds(data, b.id).length, 0);
  const total = current.reduce((s, p) => s + (p.premium ?? 0), 0);
  const needs = [count('late') && t('{n} ended', { n: count('late') }), count('soon') && t('{n} to renew soon', { n: count('soon') }), missing && t('{n} missing', { n: missing })].filter(Boolean);
  const open = current.find((p) => p.id === openId);
  const show = { data, onOpen: (p: { id: string }) => setOpenId(p.id) };
  const at = view === 'agents' || view === 'calendar' ? view : 'buildings';
  const tab = (id: string) => ({ href: id === 'buildings' ? '#insurance' : `#insurance-${id}`, 'aria-current': at === id ? ('page' as const) : undefined });
  return (
    <main className="insurance">
      <div className="title">
        <h1>{t('Insurance')}</h1>
        <div className="insurance-acts">
          <button className="updates-button" onClick={() => setUpdating(true)}><BellRing aria-hidden /><span><b>{t('Updates')}</b><small>{updatesLine(data.updates)}</small></span></button>
          <button className="primary" onClick={() => setForm({ task: { do: 'add' } })}><Plus /> {t('Add policy')}</button>
        </div>
      </div>
      <p className="facts">{needs.length > 0 && <><b className="bad">{needs.join(', ').replace(/^\p{Ll}/u, (c) => c.toUpperCase())}.</b> </>}{t(current.length === 1 ? '{n} policy in {buildings}, {cost} a year.' : '{n} policies in {buildings}, {cost} a year.', { n: current.length, buildings: plural(data.buildings.length, 'building'), cost: money(total) })}</p>
      <nav className="chips links" aria-label={t('Insurance views')}>
        <a {...tab('buildings')}><LayoutGrid /> {t('Buildings')}</a>
        <a {...tab('agents')}><UsersRound /> {t('Agents')}</a>
        <a {...tab('calendar')}><CalendarDays /> {t('Calendar')}</a>
      </nav>
      {at === 'buildings' && needs.length > 0 && <label className="check"><input type="checkbox" checked={onlyNeeds} onChange={(e) => setOnlyNeeds(e.target.checked)} /> {t('Show only what needs attention')}</label>}
      {at === 'buildings' && <BuildingGrid {...show} onlyNeeds={onlyNeeds && needs.length > 0} onAdd={(b, kind) => setForm({ task: { do: 'add', kind }, buildingId: b.id })} />}
      {at === 'agents' && <AgentBoard {...show} />}
      {at === 'calendar' && <EndCalendar {...show} />}
      {open && !form && <PolicyDialog data={data} policy={open} onClose={() => setOpenId(null)}
        onTask={(task) => setForm({ task, buildingId: open.buildingId })} />}
      {updating && <UpdatesForm updates={data.updates} onClose={() => setUpdating(false)} />}
      {form && <PolicyForm data={data} buildingId={form.buildingId} task={form.task} onClose={() => { setForm(null); if (form.task.do === 'renew') setOpenId(null); }} />}
    </main>
  );
}
