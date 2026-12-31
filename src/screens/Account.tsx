import { useEffect, useState, type ReactNode } from 'react';
import { choosePassword, enterWithLink, signIn } from '@/data/store';
import { Form } from '@/ui/bits';
import { Sky } from '@/ui/Facade';
import { LanguageSwitch } from '@/ui/LanguageSwitch';
import { Logo } from '@/ui/Logo';
import { t } from '@/lib/language';

export function Front({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="front">
      <Sky />
      <section className="card">
        <p className="logo"><Logo /> StateWide</p>
        <h1>{title}</h1>
        {children}
        <LanguageSwitch />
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
  return <Front title={offline ? t('No connection') : t('Opening StateWide')}><p role="status">{offline ? t('StateWide opens by itself when the connection is back.') : t('One moment.')}</p></Front>;
}

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Front title={t('Sign in')}>
      <Form submit={t('Sign in')} onSubmit={async () => {
        setWrong('');
        try {
          await signIn(email.trim(), password);
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Input label={t('Email')} type="email" autoComplete="username" value={email} onChange={setEmail} />
        <Input label={t('Password')} type="password" autoComplete="current-password" value={password} onChange={setPassword} />
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
      <p className="facts">{t('Forgot your password? Ask the office for a new link. Building managers open the link the office sent them.')}</p>
    </Front>
  );
}

/**
 * A personal link works on the first phone that opens it. That takes a tap, because messaging apps open links by themselves
 * to show a preview. On that phone, the link and the icon on the home screen go straight in afterwards.
 */
export function EnterWithLink({ token }: { token: string }) {
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState('');
  const enter = async (open: boolean) => {
    try {
      const answer = await enterWithLink(token, open);
      if (answer.state === 'ready') setName(answer.name);
      else location.replace('#home');
    } catch (e) {
      setWrong((e as Error).message);
    }
  };
  useEffect(() => {
    void enter(false);
    // Only once for each link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  if (wrong) return <Front title={t('This link did not open')}><p role="alert">{wrong}</p><button className="primary" onClick={() => location.reload()}>{t('Try again')}</button><p><a href="#home">{t('Go to StateWide')}</a></p></Front>;
  if (!name) return <Loading offline={false} />;
  return (
    <Front title={t('Hi {name}', { name: name.split(' ')[0] })}>
      <p>{t('This link is only for you. After you open it here, it works on this phone and nowhere else.')}</p>
      <Form submit={t('Open on this phone')} onSubmit={() => enter(true)}>{null}</Form>
    </Front>
  );
}

/** People arrive here from a link the office sent them. */
export function ChoosePassword({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState('');
  return (
    <Front title={t('Choose your password')}>
      <Form submit={t('Save and open StateWide')} onSubmit={async () => {
        setWrong('');
        try {
          await choosePassword(token, password);
          // Takes the link out of the address and out of the Back button.
          location.replace('#home');
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Input label={t('New password')} type="password" autoComplete="new-password" minLength={10} hint={t('At least 10 characters. A few words in a row are easy to remember.')} value={password} onChange={setPassword} />
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
      <p className="facts"><a href="#home">{t('I already have a password')}</a></p>
    </Front>
  );
}
