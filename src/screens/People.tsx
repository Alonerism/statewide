import { useState } from 'react';
import { Copy, LogOut, Plus } from 'lucide-react';
import { createEntryLink, createPasswordLink, removeEntryLinks, saveUrgentPhone, saveUser, signOut, useSession } from '@/data/store';
import type { Data, Role, User } from '@/data/types';
import { byName } from '@/lib/logic';
import { Dialog, Field, Form } from '@/ui/bits';
import { toast } from '@/ui/toast';
import { t } from '@/lib/language';

function PersonForm({ data, person, isMe, onClose, onAdded }: { data: Data; person?: User; isMe: boolean; onClose: () => void; onAdded: (id: string, role: Role) => void }) {
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [role, setRole] = useState<Role>(person?.role ?? 'manager');
  const [buildingIds, setBuildingIds] = useState(person?.buildingIds ?? []);
  const [active, setActive] = useState(person?.active ?? true);
  const [opensOn, setOpensOn] = useState(person?.opensOn ?? 'home');
  const [wrong, setWrong] = useState('');
  const flip = (id: string) => setBuildingIds(buildingIds.includes(id) ? buildingIds.filter((x) => x !== id) : [...buildingIds, id]);
  return (
    <Dialog title={person ? t('Edit {name}', { name: person.name }) : t('Add a person')} onClose={onClose}>
      <Form submit={person ? t('Save changes') : t('Add person')} onSubmit={async () => {
        setWrong('');
        try {
          const id = await saveUser({ id: person?.id, name: name.trim(), email: email.trim(), phone: phone.trim(), role, buildingIds: role === 'manager' ? buildingIds : [], active, opensOn: role === 'office' ? opensOn : 'home' });
          onClose();
          if (person) toast(t('Saved'));
          else onAdded(id, role);
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Field label={t('Name')} required value={name} onChange={setName} autoFocus />
        {!isMe && (
          <div className="chips" role="group" aria-label={t('What they do')}>
            <button type="button" aria-pressed={role === 'manager'} onClick={() => setRole('manager')}>{t('Building manager')}</button>
            <button type="button" aria-pressed={role === 'dispatcher'} onClick={() => setRole('dispatcher')}>{t('Sends the workers')}</button>
            <button type="button" aria-pressed={role === 'office'} onClick={() => setRole('office')}>{t('Office')}</button>
          </div>
        )}
        <div className="two">
          <Field label={t('Phone')} type="tel" value={phone} onChange={setPhone} />
          <Field label={t('Email')} type="email" required={role === 'office'} value={email} onChange={setEmail} hint={role !== 'office' ? t('Not needed. They open StateWide with a link.') : undefined} />
        </div>
        {role === 'manager' ? (
          <fieldset className="ticks">
            <legend>{t('Their buildings')}</legend>
            {[...data.buildings].sort(byName).map((b) => <label key={b.id} className="check"><input type="checkbox" checked={buildingIds.includes(b.id)} onChange={() => flip(b.id)} /> {b.name}</label>)}
            {!data.buildings.length && <p>{t('Add a building first.')}</p>}
          </fieldset>
        ) : role === 'office' ? (
          <Field label={t('Opens on')} value={opensOn} onChange={(v) => setOpensOn(v as 'home' | 'check')} hint={t('The office sees and changes everything.')} options={[{ value: 'home', label: t('Home') }, { value: 'check', label: t('Weekly check') }]} />
        ) : <p>{t('They see the jobs the office passed on, and pick the worker for each.')}</p>}
        {person && !isMe && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> {t('Can sign in')}</label>}
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
    </Dialog>
  );
}

function PasswordLink({ person, onClose }: { person: User; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Dialog title={t('Password link for {name}', { name: person.name })} onClose={onClose}>
      {url ? (
        <>
          <p>{t('Text this to {name}. It works once, for 7 days.', { name: person.name })}</p>
          <input readOnly aria-label={t('Link')} value={url} onFocus={(e) => e.target.select()} />
          <button className="primary" onClick={() => void navigator.clipboard.writeText(url).then(() => toast(t('Link copied')), () => setWrong(t('Select the link above and copy it.')))}><Copy /> {t('Copy the link')}</button>
        </>
      ) : (
        <>
          <p>{t('{name} opens the link and chooses a password. Any earlier link stops working.', { name: person.name })}</p>
          <button className="primary" onClick={() => void createPasswordLink(person.id).then(setUrl, (e: Error) => setWrong(e.message))}>{t('Make the link')}</button>
        </>
      )}
      {wrong && <p role="alert" className="bad">{wrong}</p>}
    </Dialog>
  );
}

/** For managers and whoever sends the workers: no email and no password, only a link for their phone. */
function EntryLink({ person, onClose }: { person: User; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [wrong, setWrong] = useState('');
  const [off, setOff] = useState(false);
  const fail = (e: Error) => setWrong(e.message);
  return (
    <Dialog title={t('Personal link for {name}', { name: person.name })} onClose={onClose}>
      {url ? (
        <>
          <p>{t('Text this to {name}. It works on the first phone that opens it, and nowhere else. Send it within 7 days.', { name: person.name })}</p>
          <input readOnly aria-label={t('Link')} value={url} onFocus={(e) => e.target.select()} />
          <button className="primary" onClick={() => void navigator.clipboard.writeText(url).then(() => toast(t('Link copied')), () => setWrong(t('Select the link above and copy it.')))}><Copy /> {t('Copy the link')}</button>
        </>
      ) : (
        <>
          <p>{off ? t('The links of {name} are off, and their devices are signed out.', { name: person.name }) : t('{name} opens the link once on their phone and stays signed in there, without a password. For a new phone, make a new link: it takes the place of the old phone.', { name: person.name })}</p>
          <button className="primary" onClick={() => { setWrong(''); void createEntryLink(person.id).then(setUrl, fail); }}>{off ? t('Make a new link') : t('Make the link')}</button>
          {!off && <button className="quiet" onClick={() => { setWrong(''); void removeEntryLinks(person.id).then(() => setOff(true), fail); }}>{t('Lost phone? Turn off their links')}</button>}
        </>
      )}
      {wrong && <p role="alert" className="bad">{wrong}</p>}
    </Dialog>
  );
}

/** Who can sign in. Office only. */
/** Shown to managers on urgent reports. Without a number they see nothing but the advice to call 911. */
function UrgentPhone({ now }: { now: string }) {
  const [phone, setPhone] = useState(now);
  return (
    <section className="urgent-phone">
      <h2>{t('Emergency number for managers')}</h2>
      <p className="facts">{now ? t('Managers can call it with one tap when a report is urgent.') : t('Not set. Managers don’t see a number until you add one.')}</p>
      <Form submit={t('Save number')} onSubmit={() => { saveUrgentPhone(phone.trim()); toast(t('Saved')); }}>
        <Field label={t('Phone, answered day and night')} type="tel" value={phone} onChange={setPhone} />
      </Form>
    </section>
  );
}

export function People({ data }: { data: Data }) {
  const { me, users } = useSession();
  const [open, setOpen] = useState<{ what: 'edit' | 'link' | 'entry'; id?: string } | null>(null);
  const close = () => setOpen(null);
  const person = users.find((u) => u.id === open?.id);
  const does = (u: User) => {
    if (!u.active) return t('Can not sign in');
    if (u.role === 'office') return u.opensOn === 'check' ? t('Office, weekly check') : t('Office');
    if (u.role === 'dispatcher') return t('Sends the workers');
    return data.buildings.filter((b) => u.buildingIds.includes(b.id)).map((b) => b.name).join(', ') || t('No building yet');
  };
  const sorted = [...users].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  return (
    <main className="column">
      <div className="title"><h1>{t('People')}</h1><button onClick={() => setOpen({ what: 'edit' })}><Plus /> {t('Add person')}</button></div>
      <ul className="rows people">
        {sorted.map((u) => (
          <li key={u.id}>
            <div>
              <span className="grow"><b>{u.id === me?.id ? t('{name} (you)', { name: u.name }) : u.name}</b><small>{[does(u), u.phone, u.email].filter(Boolean).join('. ')}</small></span>
              <span className="acts">{u.active && (u.role !== 'office'
                ? <button className="quiet" onClick={() => setOpen({ what: 'entry', id: u.id })}>{t('Personal link')}</button>
                : <button className="quiet" onClick={() => setOpen({ what: 'link', id: u.id })}>{t('Password link')}</button>)}
              <button className="quiet" onClick={() => setOpen({ what: 'edit', id: u.id })}>{t('Edit')}</button></span>
            </div>
          </li>
        ))}
      </ul>
      <UrgentPhone key={data.urgentPhone ?? ''} now={data.urgentPhone ?? ''} />
      <SignOut />
      {open?.what === 'edit' && <PersonForm data={data} person={person} isMe={person !== undefined && person.id === me?.id} onClose={close} onAdded={(id, role) => setOpen({ what: role !== 'office' ? 'entry' : 'link', id })} />}
      {open?.what === 'entry' && person && <EntryLink person={person} onClose={close} />}
      {open?.what === 'link' && person && <PasswordLink person={person} onClose={close} />}
    </main>
  );
}

export function SignOut({ out = t('Sign out'), busy = t('Saving…') }: { out?: string; busy?: string }) {
  const { saving, viewedBy } = useSession();
  const [wrong, setWrong] = useState('');
  // It would sign out the owner, not the person on screen.
  if (viewedBy) return null;
  return (
    <>
      <button className="quiet" disabled={saving} onClick={() => void signOut().catch((e: Error) => setWrong(e.message))}><LogOut /> {saving ? busy : out}</button>
      {wrong && <span role="alert" className="bad">{wrong}</span>}
    </>
  );
}
