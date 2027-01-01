import { useEffect, useState } from 'react';
import { Mail, MessageSquare } from 'lucide-react';
import { LIVE, connectSending, disconnectSending, readSending, testSending, useSession } from '@/data/store';
import type { Data, SendingPage, SentMessage } from '@/data/types';
import { heard, locale, t } from '@/lib/language';
import { titleShown } from '@/lib/problems';
import { Dialog, Field, Form } from '@/ui/bits';
import './sending.css';

type Channel = 'text' | 'email';
const at = (iso: string) => new Date(iso).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const SERVICES = { quo: 'Quo', twilio: 'Twilio', google: 'Google', smtp: 'SMTP' };
/** +13105550100 as (310) 555-0100. */
const shown = (from: string) => from.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

/** The number and address StateWide sends from, and everything that went out. Office only. */
export function Sending({ data }: { data: Data }) {
  const [page, setPage] = useState<SendingPage | null>(null);
  const [wrong, setWrong] = useState('');
  const [open, setOpen] = useState<{ what: 'connect' | 'test'; channel: Channel } | null>(null);
  // Read again when a count changes, and now and then, because a text can take a while to arrive.
  useEffect(() => {
    const read = () => void readSending().then((p) => { setPage(p); setWrong(''); }, (e: Error) => setWrong(e.message));
    read();
    const timer = setInterval(read, 10_000);
    return () => clearInterval(timer);
  }, [data.sending]);
  if (!page) return <main className="column"><h1>{t('Texts and emails')}</h1>{wrong ? <p role="alert" className="bad">{wrong}</p> : <p role="status">{t('Loading…')}</p>}</main>;
  const show = (next: SendingPage) => { setPage(next); setOpen(null); };
  return (
    <main className="column">
      <h1>{t('Texts and emails')}</h1>
      <p className="facts">{t('Jobs go to the workers from here, and warnings before a policy ends go to the people picked on the Insurance page.')}</p>
      <div className="two senders">
        {(['text', 'email'] as const).map((channel) => <Sender key={channel} channel={channel} page={page} onOpen={(what) => setOpen({ what, channel })} onChange={show} />)}
      </div>
      <h2>{t('What went out')}</h2>
      {page.messages.length ? <ul className="rows sent">{page.messages.map((m) => <Row key={m.id} m={m} />)}</ul> : <p className="empty">{t('Nothing yet. Messages that people send from their own phones don’t show here.')}</p>}
      {open?.what === 'connect' && <Connect channel={open.channel} practice={page.practice} onClose={() => setOpen(null)} onDone={show} />}
      {open?.what === 'test' && <Test channel={open.channel} onClose={() => setOpen(null)} onDone={show} />}
    </main>
  );
}

function Sender({ channel, page, onOpen, onChange }: { channel: Channel; page: SendingPage; onOpen: (what: 'connect' | 'test') => void; onChange: (p: SendingPage) => void }) {
  const a = page[channel];
  const [sure, setSure] = useState(false);
  const [wrong, setWrong] = useState('');
  const Icon = channel === 'text' ? MessageSquare : Mail;
  return (
    <section className={`card sender ${a?.works ? 'on' : ''}`}>
      <h2><Icon aria-hidden /> {channel === 'text' ? t('Texts') : t('Emails')}</h2>
      {a ? (
        <>
          <p><b>{a.provider === 'practice' ? t('Practice, nothing is really sent') : shown(a.from)}</b></p>
          {a.works ? a.provider !== 'practice' && <small>{t('Through {service}, connected {day} by {name}', { service: SERVICES[a.provider], day: at(a.on), name: a.by })}</small>
            : <p role="alert" className="bad">{t('The saved key can’t be read any more. Connect it again.')}</p>}
          {sure ? (
            <div className="acts"><button onClick={() => void disconnectSending(channel).then((p) => { setSure(false); onChange(p); }, (e: Error) => setWrong(e.message))}>{t('Yes, disconnect')}</button><button className="quiet" onClick={() => setSure(false)}>{t('Keep it#connected')}</button></div>
          ) : (
            <div className="acts">{a.works ? <button onClick={() => onOpen('test')}>{t('Send a test')}</button> : <button className="primary" onClick={() => onOpen('connect')}>{t('Connect')}</button>}<button className="quiet" onClick={() => setSure(true)}>{t('Disconnect')}</button></div>
          )}
        </>
      ) : (
        <>
          <p>{channel === 'text' ? t('Not connected. Jobs open in your own phone’s texts, as before.') : t('Not connected. Jobs open in your own email, as before.')}</p>
          <div className="acts"><button className="primary" onClick={() => onOpen('connect')}>{channel === 'text' ? t('Connect a number') : t('Connect an address')}</button></div>
        </>
      )}
      {wrong && <p role="alert" className="bad">{wrong}</p>}
    </section>
  );
}

const WHAT = (m: SentMessage) => (m.about === 'job' ? titleShown(m.subject) : m.about === 'test' ? t('Test') : m.subject);

function Row({ m }: { m: SentMessage }) {
  const state = m.state === 'failed' ? t('Did not arrive') : m.state === 'delivered' ? t('Arrived') : m.state === 'sending' ? t('Sending…') : m.channel === 'email' ? t('Sent') : t('On its way');
  const Icon = m.channel === 'text' ? MessageSquare : Mail;
  const inside = (
    <>
      <Icon className="by" aria-label={m.channel === 'text' ? t('Text') : t('Email')} />
      <span className="grow">
        <b>{m.name}</b><small>{WHAT(m)}</small>
        <small>{[shown(m.address), at(m.at), m.by].filter(Boolean).join(', ')}</small>
        {m.why && <small className="bad">{heard(m.why)}</small>}
      </span>
      <span className={`tag ${m.state === 'failed' ? 'urgent' : m.state === 'delivered' ? 'yes' : ''}`}>{state}</span>
    </>
  );
  return <li>{m.repairId ? <a href={`#repair-${m.repairId}`}>{inside}</a> : <div>{inside}</div>}</li>;
}

/** What to do first, and then what to paste. The server tries the details before it keeps them. */
function Connect({ channel, practice, onClose, onDone }: { channel: Channel; practice: boolean; onClose: () => void; onDone: (p: SendingPage) => void }) {
  const [service, setService] = useState<'quo' | 'twilio' | 'google' | 'smtp'>(channel === 'text' ? 'quo' : 'google');
  const [secret, setSecret] = useState('');
  const [address, setAddress] = useState('');
  const [sid, setSid] = useState('');
  const [number, setNumber] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('587');
  const [user, setUser] = useState('');
  const [numbers, setNumbers] = useState<{ id: string; number: string; name: string }[]>([]);
  const [numberId, setNumberId] = useState('');
  const [wrong, setWrong] = useState('');
  const connect = async (account: object) => {
    setWrong('');
    try {
      const { choose, page } = await connectSending(channel, account);
      if (!choose) return onDone(page);
      setNumbers(choose);
      setNumberId(choose[0].id);
    } catch (e) {
      setWrong((e as Error).message);
    }
  };
  const details = { quo: { secret, numberId: numberId || undefined }, twilio: { secret, sid, number }, google: { secret, address }, smtp: { secret, address, host, port: Number(port), user } }[service];
  const steps = {
    quo: [t('Open an account at quo.com and pick a number for StateWide.'), t('In Quo, open Settings, then Trust, and fill in the registration. Texts only go out once it is approved.'), t('In Quo, open Settings, then API, make a key and paste it here.')],
    twilio: [t('Open an account at twilio.com, buy a number and finish its registration.'), t('Copy the Account SID and the Auth Token from the first page of the console.')],
    google: [t('Sign in to the Google account that StateWide should send from, and turn on 2-Step Verification.'), t('Open myaccount.google.com/apppasswords, make a password named StateWide and paste it here.')],
    smtp: [t('For email that is not with Google. The email service lists these under SMTP.')],
  }[service];
  const name = (s: typeof service) => (s === 'smtp' ? t('Another service') : SERVICES[s]);
  return (
    <Dialog title={channel === 'text' ? t('Connect a number') : t('Connect an address')} onClose={onClose}>
      <div className="chips" role="group" aria-label={t('Service')}>
        {(channel === 'text' ? ['quo', 'twilio'] as const : ['google', 'smtp'] as const).map((s) => <button key={s} type="button" aria-pressed={service === s} onClick={() => { setService(s); setSecret(''); setNumbers([]); setNumberId(''); setWrong(''); }}>{name(s)}</button>)}
      </div>
      <ol className="howto">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {LIVE ? (
        <Form submit={numbers.length ? t('Use this number') : t('Check and connect')} onSubmit={() => connect({ provider: service, ...details })}>
          {(service === 'google' || service === 'smtp') && <Field label={t('Email address')} type="email" required value={address} onChange={setAddress} autoFocus />}
          {service === 'smtp' && <><div className="two"><Field label={t('Server')} required value={host} onChange={setHost} /><Field label={t('Port')} value={port} onChange={setPort} options={['587', '465', '2525'].map((p) => ({ value: p, label: p }))} /></div><Field label={t('User name')} required value={user} onChange={setUser} /></>}
          {service === 'twilio' && <><Field label="Account SID" required value={sid} onChange={setSid} autoFocus /><Field label={t('Phone number')} type="tel" required value={number} onChange={setNumber} /></>}
          <Field label={service === 'quo' ? t('API key') : service === 'twilio' ? 'Auth Token' : service === 'google' ? t('App password') : t('Password')} type="password" required value={secret} onChange={(v) => { setSecret(v); setNumbers([]); setNumberId(''); }} hint={t('Kept locked on the server. Nobody can see it again, so change it by connecting again.')} />
          {numbers.length > 0 && <Field label={t('Which number?')} value={numberId} onChange={setNumberId} options={numbers.map((n) => ({ value: n.id, label: [shown(n.number), n.name].filter(Boolean).join(', ') }))} />}
        </Form>
      ) : <p className="note">{t('This is the sample, so there is nothing to paste here. Try how it looks once it is connected.')}</p>}
      {practice && <button type="button" className={LIVE ? 'quiet' : 'primary'} onClick={() => void connect({ provider: 'practice', secret: '', from: 'Practice' })}>{t('Practice without sending')}</button>}
      {wrong && <p role="alert" className="bad">{wrong}</p>}
    </Dialog>
  );
}

function Test({ channel, onClose, onDone }: { channel: Channel; onClose: () => void; onDone: (p: SendingPage) => void }) {
  const { me } = useSession();
  const [to, setTo] = useState((channel === 'text' ? me?.phone : me?.email) ?? '');
  const [wrong, setWrong] = useState('');
  return (
    <Dialog title={channel === 'text' ? t('Send a test text') : t('Send a test email')} onClose={onClose}>
      <Form submit={t('Send a test')} onSubmit={async () => {
        setWrong('');
        try {
          onDone(await testSending(channel, to.trim()));
        } catch (e) {
          setWrong((e as Error).message);
        }
      }}>
        <Field label={channel === 'text' ? t('Your phone number') : t('Your email address')} type={channel === 'text' ? 'tel' : 'email'} required value={to} onChange={setTo} autoFocus />
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
    </Dialog>
  );
}
