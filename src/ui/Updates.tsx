import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { newId, saveUpdates, useData, useSession } from '@/data/store';
import type { InsuranceUpdates, UpdatePerson } from '@/data/types';
import { NOTICE_DAYS } from '@/lib/insurance';
import { Dialog, Field, Form } from './bits';
import { toast } from './toast';
import { t } from '@/lib/language';

const DAYS = [90, 60, 30, 14, 7];

const who = (u: InsuranceUpdates) => (u.people.length === 1 ? u.people[0].name : t('{n} people', { n: u.people.length }));
export const updatesLine = (u: InsuranceUpdates | undefined) =>
  !u || !u.people.length ? t('Choose when, and who gets them') : !u.before.length ? t('Only after it ended, to {people}', { people: who(u) }) : t('{days} days before, to {people}', { days: [...u.before].sort((a, b) => b - a).join(', '), people: who(u) });

const blank = (more: Partial<UpdatePerson> = {}): UpdatePerson => ({ id: newId(), name: '', email: '', phone: '', by: 'email', ...more });

/** When the office is warned that a policy ends, and who gets the warning. It says when nothing can be sent yet. */
export function UpdatesForm({ updates, onClose }: { updates: InsuranceUpdates | undefined; onClose: () => void }) {
  const { users } = useSession();
  const on = useData().sending;
  /** The ways somebody picked that StateWide can't send yet. */
  const off = (['email', 'text'] as const).filter((by) => !on?.[by]);
  const [before, setBefore] = useState(updates?.before ?? NOTICE_DAYS);
  const [people, setPeople] = useState<UpdatePerson[]>(updates?.people.length ? updates.people : [blank()]);
  const change = (id: string, next: Partial<UpdatePerson>) => setPeople(people.map((p) => (p.id === id ? { ...p, ...next } : p)));
  const known = users.filter((u) => u.role === 'office' && u.active && u.email && !people.some((p) => p.email === u.email));

  const save = () => {
    saveUpdates({ before: [...before].sort((a, b) => b - a), people: people.map((p) => ({ ...p, name: p.name.trim(), email: p.by === 'text' ? '' : p.email.trim(), phone: p.by === 'email' ? '' : p.phone.trim() })) });
    toast(t('Saved'));
    onClose();
  };
  return (
    <Dialog title={t('Insurance updates')} onClose={onClose}>
      {off.length > 0 && <p className="note updates-note">{off.length === 2 ? t('Nothing is sent yet, because no number or email address is connected.') : off[0] === 'text' ? t('Emails go out. Texts don’t yet, because no number is connected.') : t('Texts go out. Emails don’t yet, because no email address is connected.')} <a href="#sending" onClick={onClose}>{t('Texts and emails')}</a></p>}
      <Form submit={t('Save')} onSubmit={save}>
        <fieldset>
          <legend>{t('Warn before a policy ends')}</legend>
          <div className="chips">
            {DAYS.map((d) => <button key={d} type="button" aria-pressed={before.includes(d)} onClick={() => setBefore(before.includes(d) ? before.filter((x) => x !== d) : [...before, d])}>{t('{n} days before', { n: d })}</button>)}
          </div>
          <small>{t('And once more on the day after it ended.')}</small>
        </fieldset>
        <fieldset className="updates-people">
          <legend>{t('Who gets them?')}</legend>
          {people.map((p) => (
            <div key={p.id} className="updates-person">
              <div className="two">
                <Field label={t('Name')} required value={p.name} onChange={(name) => change(p.id, { name })} maxLength={200} />
                <Field label={t('Send by')} value={p.by} onChange={(by) => change(p.id, { by: by as UpdatePerson['by'] })}
                  options={[{ value: 'email', label: t('Email') }, { value: 'text', label: t('Text message') }, { value: 'both', label: t('Email and text') }]} />
                {p.by !== 'text' && <Field label={t('Email')} type="email" required value={p.email} onChange={(email) => change(p.id, { email })} />}
                {p.by !== 'email' && <Field label={t('Mobile phone')} type="tel" required value={p.phone} onChange={(phone) => change(p.id, { phone })} />}
              </div>
              <button type="button" className="icon" aria-label={t('Remove {name}', { name: p.name || t('this person') })} onClick={() => setPeople(people.filter((x) => x.id !== p.id))}><X /></button>
            </div>
          ))}
          <div className="acts">
            <button type="button" onClick={() => setPeople([...people, blank()])}><Plus /> {t('Add a person')}</button>
            {known.map((u) => <button key={u.id} type="button" className="quiet" onClick={() => setPeople([...people.filter((p) => p.name || p.email || p.phone), blank({ name: u.name, email: u.email, phone: u.phone })])}><Plus /> {u.name}</button>)}
          </div>
        </fieldset>
      </Form>
    </Dialog>
  );
}
