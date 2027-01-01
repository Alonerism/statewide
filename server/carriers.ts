import { createTransport, type SendMailOptions } from 'nodemailer';
import { z } from 'zod';

/** The services that carry a text or an email. Another one only has to offer these. */
export interface Carrier {
  /** Gives the service's own id for the message. Throws NotSent when it did not go. */
  send(m: { id: string; to: string; subject: string; text: string }): Promise<string>;
  /** What became of it. Null while the service doesn't know yet, and left out when it never tells. */
  look?(id: string): Promise<{ arrived: boolean; why: string } | null>;
}

/** The message says why, in words to show. `again` means that trying later can work. */
export class NotSent extends Error {
  constructor(why: string, public again = false) {
    super(why);
  }
}

export const WHY = {
  key: 'The account did not accept the key or password. Connect it again under Texts and emails.',
  waiting: 'The phone companies have not approved the number yet.',
  stopped: 'They asked to get no more texts. They can text START to your number to change that.',
  number: 'That number can not get texts. Check it.',
  area: 'That phone number has no area code.',
  address: 'That email address was refused. Check it.',
  credit: 'The texting account is out of credit.',
  busy: 'The service is busy. Try again in a few minutes.',
  refused: 'The service refused the message.',
  blocked: 'The phone company blocked it.',
  unsure: 'No answer came back, so it may or may not have arrived. Ask them before you send it again.',
  lost: 'The phone company could not deliver it. Check the number.',
};

/** What a US number looks like to the services. Null when it can't be one. */
export function usNumber(phone: string): string | null {
  const digits = phone.replace(/(ext|x|#).*$/i, '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? `+1${digits}` : null;
}

const needed = z.string().trim().min(1).max(300);
/** Google shows its password in groups of four. */
const password = needed.transform((s) => s.replace(/\s/g, ''));
const email = z.email('Check the email address.').max(200);
/** What the office types in to connect a service. `secret` names the field that is locked away and never shown again. */
export const account = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('quo'), secret: needed, number: z.string().max(40).optional(), numberId: z.string().regex(/^PN\w+$/).optional() }),
  z.object({ provider: z.literal('twilio'), secret: needed, sid: z.string().trim().regex(/^AC[0-9a-f]{32}$/i), number: needed }),
  z.object({ provider: z.literal('google'), secret: password, address: email }),
  z.object({ provider: z.literal('smtp'), secret: needed, address: email, user: needed, host: z.string().trim().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i), port: z.union([z.literal(465), z.literal(587), z.literal(2525)]) }),
  z.object({ provider: z.literal('practice'), secret: z.string(), from: needed }),
]);
export type Account = z.infer<typeof account>;
export type Channel = 'text' | 'email';
export const channelOf = { quo: 'text', twilio: 'text', google: 'email', smtp: 'email' } as const;

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export interface Mailer { verify(): Promise<unknown>; sendMail(m: SendMailOptions): Promise<{ messageId: string }> }
export interface Outside { fetch: Fetch; mailer: (a: { host: string; port: number; user: string; pass: string }) => Mailer }

const PATIENCE_MS = 15_000;
export const outside: Outside = {
  fetch,
  mailer: ({ host, port, user, pass }) => createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass }, connectionTimeout: PATIENCE_MS, greetingTimeout: PATIENCE_MS, socketTimeout: PATIENCE_MS,
  }),
};

/** `sends` means that no answer leaves it open whether the message went out. */
async function ask(out: Outside, url: string, init: RequestInit, sends = false): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    const res = await out.fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(PATIENCE_MS) });
    return { status: res.status, body: await res.json().catch(() => ({})) as Record<string, unknown> };
  } catch {
    throw new NotSent(sends ? WHY.unsure : WHY.busy, !sends);
  }
}

// Quo

const QUO = 'https://api.quo.com';
const quoHeaders = (key: string) => ({ authorization: key, 'quo-api-version': '2026-03-30', 'content-type': 'application/json' });

function quoProblem({ status, body }: { status: number; body: Record<string, unknown> }): NotSent {
  const title = String(body.title ?? '');
  if (/registration not approved|not tfn registered/i.test(title)) return new NotSent(WHY.waiting);
  if (/opted out/i.test(title)) return new NotSent(WHY.stopped);
  if (/phone number/i.test(title) && status === 400) return new NotSent(WHY.number);
  if (status === 401 || status === 403) return new NotSent(/cap/i.test(title) ? WHY.busy : WHY.key);
  if (status === 402) return new NotSent(WHY.credit);
  if (status === 429 || status >= 500) return new NotSent(WHY.busy, true);
  return new NotSent(WHY.refused);
}

export interface QuoNumber { id: string; number: string; name: string }
/** Also shows whether the key works. */
export async function quoNumbers(out: Outside, key: string): Promise<QuoNumber[]> {
  const got = await ask(out, `${QUO}/phone-numbers?limit=50`, { headers: quoHeaders(key) });
  if (got.status !== 200) throw quoProblem(got);
  return (got.body.data as { id: string; phoneNumber: string; name: string }[]).map((n) => ({ id: n.id, number: n.phoneNumber, name: n.name }));
}

const quo = (out: Outside, key: string, from: string): Carrier => ({
  async send({ to, text }) {
    const got = await ask(out, `${QUO}/messages`, { method: 'POST', headers: quoHeaders(key), body: JSON.stringify({ from, to: [to], content: text.slice(0, 1600) }) }, true);
    if (got.status !== 202 && got.status !== 200) throw quoProblem(got);
    return String((got.body.data as { id?: string } | undefined)?.id ?? '');
  },
  async look(id) {
    const got = await ask(out, `${QUO}/messages/${encodeURIComponent(id)}`, { headers: quoHeaders(key) });
    const state = got.status === 200 ? (got.body.data as { status: string }).status : '';
    return state === 'delivered' ? { arrived: true, why: '' } : state === 'failed' || state === 'undelivered' ? { arrived: false, why: WHY.lost } : null;
  },
});

// Twilio

const TWILIO = 'https://api.twilio.com/2010-04-01/Accounts';
const twilioHeaders = (sid: string, key: string) => ({ authorization: `Basic ${Buffer.from(`${sid}:${key}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' });

/** Twilio's numbers for what went wrong: https://www.twilio.com/docs/api/errors */
function twilioWhy(code: number): string {
  if (code === 21610) return WHY.stopped;
  if ([30032, 30034, 30035].includes(code)) return WHY.waiting;
  if ([21211, 21214, 21217, 21614, 30003, 30005, 30006].includes(code)) return WHY.number;
  if (code === 30007) return WHY.blocked;
  return '';
}

const twilio = (out: Outside, sid: string, key: string, from: string): Carrier => ({
  async send({ to, text }) {
    const got = await ask(out, `${TWILIO}/${sid}/Messages.json`, { method: 'POST', headers: twilioHeaders(sid, key), body: new URLSearchParams({ From: from, To: to, Body: text.slice(0, 1600) }).toString() }, true);
    if (got.status === 201 || got.status === 200) return String(got.body.sid ?? '');
    if (got.status === 401) throw new NotSent(WHY.key);
    if (got.status === 429 || got.status >= 500) throw new NotSent(WHY.busy, true);
    throw new NotSent(twilioWhy(Number(got.body.code)) || WHY.refused);
  },
  async look(id) {
    const { body } = await ask(out, `${TWILIO}/${sid}/Messages/${encodeURIComponent(id)}.json`, { headers: twilioHeaders(sid, key) });
    return body.status === 'delivered' ? { arrived: true, why: '' } : body.status === 'failed' || body.status === 'undelivered' ? { arrived: false, why: twilioWhy(Number(body.error_code)) || WHY.lost } : null;
  },
});

// Email

function mailProblem(e: unknown, sends: boolean): NotSent {
  const { code, responseCode, command } = e as { code?: string; responseCode?: number; command?: string };
  if (code === 'EAUTH' || code === 'ENOAUTH') return new NotSent(WHY.key);
  if (code === 'EENVELOPE') return responseCode && responseCode < 500 ? new NotSent(WHY.busy, true) : new NotSent(WHY.address);
  if (responseCode) return responseCode < 500 ? new NotSent(WHY.busy, true) : new NotSent(WHY.refused);
  // Once the content is on its way, no answer leaves it open.
  return sends && command === 'DATA' ? new NotSent(WHY.unsure) : new NotSent(WHY.busy, true);
}

const mailerFor = (out: Outside, a: Extract<Account, { provider: 'google' | 'smtp' }>) =>
  out.mailer(a.provider === 'google' ? { host: 'smtp.gmail.com', port: 465, user: a.address, pass: a.secret } : { host: a.host, port: a.port, user: a.user, pass: a.secret });

const mail = (out: Outside, a: Extract<Account, { provider: 'google' | 'smtp' }>): Carrier => ({
  async send({ id, to, subject, text }) {
    try {
      const sent = await mailerFor(out, a).sendMail({ from: { name: 'StateWide', address: a.address }, to: { name: '', address: to }, subject, text, messageId: `<${id}@${a.address.split('@')[1]}>` });
      return sent.messageId;
    } catch (e) {
      throw mailProblem(e, true);
    }
  },
});

/** Sends nothing anywhere. A number or address with "fail" or ending in 0000 shows what a failure looks like. */
const practice: Carrier = {
  async send({ id, to }) {
    if (to.includes('fail')) throw new NotSent(WHY.address);
    return to.endsWith('0000') ? `${id}-lost` : id;
  },
  look: async (id) => (id.endsWith('-lost') ? { arrived: false, why: WHY.lost } : { arrived: true, why: '' }),
};

export function carrierFor(a: Account, out: Outside): Carrier {
  if (a.provider === 'quo') return quo(out, a.secret, a.numberId ?? '');
  if (a.provider === 'twilio') return twilio(out, a.sid, a.secret, a.number);
  return a.provider === 'practice' ? practice : mail(out, a);
}

/** Asks the service whether these details work, without sending anything. Throws NotSent when they don't. */
export async function tryAccount(a: Account, out: Outside): Promise<Account | QuoNumber[]> {
  if (a.provider === 'quo') {
    const numbers = await quoNumbers(out, a.secret);
    const one = numbers.length === 1 ? numbers[0] : numbers.find((n) => n.id === a.numberId);
    return one ? { ...a, numberId: one.id, number: one.number } : numbers;
  }
  if (a.provider === 'twilio') {
    const number = usNumber(a.number);
    if (!number) throw new NotSent('Check the phone number.');
    const { status, body } = await ask(out, `${TWILIO}/${a.sid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(number)}`, { headers: twilioHeaders(a.sid, a.secret) });
    if (status === 401 || status === 403 || status === 404) throw new NotSent(WHY.key);
    if (status !== 200) throw new NotSent(WHY.busy, true);
    if (!(body.incoming_phone_numbers as unknown[] | undefined)?.length) throw new NotSent('That account does not have this number.');
    return { ...a, number };
  }
  if (a.provider !== 'practice') {
    try {
      await mailerFor(out, a).verify();
    } catch (e) {
      throw mailProblem(e, false);
    }
  }
  return a;
}
