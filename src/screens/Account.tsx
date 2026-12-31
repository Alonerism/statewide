import { useEffect, useState, type ReactNode } from 'react';
import { choosePassword, enterWithLink, signIn } from '@/data/store';
import { Form } from '@/ui/bits';
import { Sky } from '@/ui/Facade';
import { Logo } from '@/ui/Logo';

export function Front({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="front">
      <Sky />
      <section className="card">
        <p className="logo"><Logo /> StateWide</p>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}

function Input({ label, type, value, onChange, autoComplete, hint, minLength }: { label: string; type: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string; minLength?: number }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} name={type} required value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} minLength={minLength} autoCapitalize="none" spellCheck={false} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Loading({ offline }: { offline: boolean }) {
  return <Front title={offline ? 'No connection' : 'Opening StateWide'}><p role="status">{offline ? 'StateWide opens by itself when the connection is back.' : 'One moment.'}</p></Front>;
}

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Front title="Sign in">
      <Form submit="Sign in" onSubmit={async () => {
        setWrong('');
        try {
          await signIn(email.trim(), password);
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Input label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} />
        <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
      <p className="facts">Forgot your password? Ask the office for a new link. Building managers open the link the office sent them.</p>
    </Front>
  );
}

/** A manager's personal link opens their page at once. The link then leaves the address bar. */
export function EnterWithLink({ token }: { token: string }) {
  const [wrong, setWrong] = useState('');
  useEffect(() => {
    enterWithLink(token).then(() => location.replace('#home'), (e: Error) => setWrong(e.message));
  }, [token]);
  if (!wrong) return <Loading offline={false} />;
  return <Front title="This link did not open"><p role="alert">{wrong}</p><button className="primary" onClick={() => location.reload()}>Try again</button><p><a href="#home">Go to StateWide</a></p></Front>;
}

/** People arrive here from a link the office sent them. */
export function ChoosePassword({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Front title="Choose your password">
      <Form submit="Save and open StateWide" onSubmit={async () => {
        setWrong('');
        try {
          await choosePassword(token, password);
          // Takes the link out of the address and out of the Back button.
          location.replace('#home');
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Input label="New password" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters. A few words in a row are easy to remember." value={password} onChange={setPassword} />
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
      <p className="facts"><a href="#home">I already have a password</a></p>
    </Front>
  );
}
