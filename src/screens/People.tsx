import { useState } from 'react';
import { Copy, LogOut, Plus } from 'lucide-react';
import { createPasswordLink, saveUser, signOut, useSession } from '@/data/store';
import type { Data, Role, User } from '@/data/types';
import { Dialog, Field, Form } from '@/ui/bits';
import { toast } from '@/ui/toast';

function PersonForm({ data, person, isMe, onClose, onAdded }: { data: Data; person?: User; isMe: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [role, setRole] = useState<Role>(person?.role ?? 'manager');
  const [buildingIds, setBuildingIds] = useState(person?.buildingIds ?? []);
  const [active, setActive] = useState(person?.active ?? true);
  const [wrong, setWrong] = useState('');
  const flip = (id: string) => setBuildingIds(buildingIds.includes(id) ? buildingIds.filter((x) => x !== id) : [...buildingIds, id]);
  return (
    <Dialog title={person ? `Edit ${person.name}` : 'Add a person'} onClose={onClose}>
      <Form submit={person ? 'Save changes' : 'Add person'} onSubmit={async () => {
        setWrong('');
        try {
          const id = await saveUser({ id: person?.id, name: name.trim(), email: email.trim(), role, buildingIds: role === 'manager' ? buildingIds : [], active });
          onClose();
          if (person) toast('Saved');
          else onAdded(id);
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <div className="two">
          <Field label="Name" required value={name} onChange={setName} autoFocus />
          <Field label="Email" type="email" required value={email} onChange={setEmail} />
        </div>
        {!isMe && (
          <div className="chips" role="group" aria-label="What they do">
            <button type="button" aria-pressed={role === 'manager'} onClick={() => setRole('manager')}>Building manager</button>
            <button type="button" aria-pressed={role === 'office'} onClick={() => setRole('office')}>Office</button>
          </div>
        )}
        {role === 'manager' ? (
          <fieldset>
            <legend>Their buildings</legend>
            {data.buildings.map((b) => <label key={b.id} className="check"><input type="checkbox" checked={buildingIds.includes(b.id)} onChange={() => flip(b.id)} /> {b.name}</label>)}
            {!data.buildings.length && <p>Add a building first.</p>}
          </fieldset>
        ) : <p>The office sees and changes everything.</p>}
        {person && !isMe && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Can sign in</label>}
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
    </Dialog>
  );
}

function PasswordLink({ person, onClose }: { person: User; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Dialog title={`Password link for ${person.name}`} onClose={onClose}>
      {url ? (
        <>
          <p>Text this to {person.name}. It works once, for 7 days.</p>
          <input readOnly aria-label="Link" value={url} onFocus={(e) => e.target.select()} />
          <button className="primary" onClick={() => void navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => setWrong('Select the link above and copy it.'))}><Copy /> Copy the link</button>
        </>
      ) : (
        <>
          <p>{person.name} opens the link and chooses a password. Any earlier link stops working.</p>
          <button className="primary" onClick={() => void createPasswordLink(person.id).then(setUrl, (e: Error) => setWrong(e.message))}>Make the link</button>
        </>
      )}
      {wrong && <p role="alert" className="bad">{wrong}</p>}
    </Dialog>
  );
}

/** Who can sign in. Office only. */
export function People({ data }: { data: Data }) {
  const { me, users } = useSession();
  const [open, setOpen] = useState<{ what: 'edit' | 'link'; id?: string } | null>(null);
  const close = () => setOpen(null);
  const person = users.find((u) => u.id === open?.id);
  const does = (u: User) => {
    if (!u.active) return 'Can not sign in';
    if (u.role === 'office') return 'Office';
    return data.buildings.filter((b) => u.buildingIds.includes(b.id)).map((b) => b.name).join(', ') || 'No building yet';
  };
  const sorted = [...users].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  return (
    <main className="column">
      <div className="title"><h1>People</h1><button onClick={() => setOpen({ what: 'edit' })}><Plus /> Add person</button></div>
      <ul className="rows">
        {sorted.map((u) => (
          <li key={u.id}>
            <div>
              <span className="grow"><b>{u.name}{u.id === me?.id && ' (you)'}</b><small>{does(u)}. {u.email}</small></span>
              {u.active && <button className="quiet" onClick={() => setOpen({ what: 'link', id: u.id })}>Password link</button>}
              <button className="quiet" onClick={() => setOpen({ what: 'edit', id: u.id })}>Edit</button>
            </div>
          </li>
        ))}
      </ul>
      <SignOut />
      {open?.what === 'edit' && <PersonForm data={data} person={person} isMe={person !== undefined && person.id === me?.id} onClose={close} onAdded={(id) => setOpen({ what: 'link', id })} />}
      {open?.what === 'link' && person && <PasswordLink person={person} onClose={close} />}
    </main>
  );
}

export function SignOut() {
  const { saving } = useSession();
  const [wrong, setWrong] = useState('');
  return (
    <>
      <button className="quiet" disabled={saving} onClick={() => void signOut().catch((e: Error) => setWrong(e.message))}><LogOut /> {saving ? 'Saving…' : 'Sign out'}</button>
      {wrong && <span role="alert" className="bad">{wrong}</span>}
    </>
  );
}
