import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, X } from 'lucide-react';
import type { Repair } from '@/data/types';
import type { Alert } from '@/lib/logic';
import { titleShown } from '@/lib/problems';
import { showDay, today } from '@/lib/dates';
import { KindIcon } from './kind';
import { say, t } from '@/lib/language';
import { useWords } from './words';

/** Closes at once, unless something was typed: then it asks first. Pass typing when the dialog stays open after saving. */
export function Dialog({ title, onClose, children, typing, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; typing?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const typed = useRef(false);
  const [asking, setAsking] = useState(false);
  const id = useId();
  const w = useWords();
  const leave = () => (typing ?? typed.current ? setAsking(true) : onClose());
  const latest = useRef(leave);
  latest.current = leave;
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const back = () => latest.current();
    addEventListener('hashchange', back);
    return () => removeEventListener('hashchange', back);
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide-box' : undefined} aria-labelledby={id} onInput={() => { typed.current = true; }} onCancel={(e) => { e.preventDefault(); leave(); }}>
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon" aria-label={w.close} onClick={leave}><X /></button>
      </header>
      {asking && (
        <p className="note sure" role="alert">{t('Throw away what you typed?')}
          <button type="button" onClick={onClose}>{t('Throw away')}</button>
          <button type="button" className="primary" onClick={() => setAsking(false)}>{t('Keep writing')}</button>
        </p>
      )}
      {children}
    </dialog>
  );
}

/** While busy says what it is waiting for, and cannot be sent. */
export function Form({ onSubmit, submit, children, aside, busy = '' }: { onSubmit: () => void | Promise<void>; submit: string; children: ReactNode; aside?: ReactNode; busy?: string }) {
  const w = useWords();
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (lock.current || busy) return;
    for (const el of e.currentTarget.elements) {
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.required && !el.value.trim()) {
        el.setCustomValidity(w.fill);
        el.reportValidity();
        el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
        return;
      }
    }
    lock.current = true;
    setSending(true);
    try {
      await onSubmit();
    } finally {
      lock.current = false;
      setSending(false);
    }
  };
  return (
    <form onSubmit={(e) => void send(e)}>
      {children}
      <footer>
        <button className="primary" disabled={sending || busy !== ''}>{busy || (sending ? w.sending : submit)}</button>
        {aside}
      </footer>
    </form>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  hint?: string;
  rows?: number;
  options?: { value: string; label: string }[];
  suggestions?: string[];
  min?: string;
  max?: string;
  maxLength?: number;
  autoFocus?: boolean;
  /** Can stay empty, but someone will ask for it, so it isn't called optional. */
  wanted?: boolean;
};

/** At least 7 digits, with anything between and after them, such as ext. 4. */
const PHONE = String.raw`(\D*\d){7,}.*`;
const NUMBER = String.raw`\s*\$?\s*(\d+|\d{1,3}(,\d{3})+)?(\.\d{1,2})?\s*`;
/** What a number field holds. Null when it is empty. */
export const num = (s: string) => {
  const digits = s.replace(/[$,\s]/g, '');
  return digits === '' || !Number.isFinite(Number(digits)) ? null : Number(digits);
};

export function Field({ label, value, onChange, type = 'text', required, hint, rows, options, suggestions, min, max, maxLength, autoFocus, wanted }: FieldProps) {
  const w = useWords();
  const id = useId();
  const common = { id, value, maxLength: options ? undefined : maxLength, required, autoFocus, 'aria-describedby': hint ? `${id}-hint` : undefined };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{!required && !wanted && !options && <span> {w.optional}</span>}</label>
      {options ? (
        <select {...common} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        // A number field drops what it doesn't know, so 1:30 became 130 and 12,50 became 1250. This one says so instead.
        <input {...common} {...(type === 'number' ? { type: 'text', inputMode: 'decimal' as const, pattern: NUMBER, title: w.number } : { type, min, max, ...(type === 'tel' ? { pattern: PHONE, title: t('A phone number with at least 7 digits') } : {}) })}
          list={suggestions ? `${id}-list` : undefined} onChange={(e) => onChange(e.target.value)} />
      )}
      {suggestions && <datalist id={`${id}-list`}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

const SURE = {
  date: say('Delete this date for good?'), policy: say('Delete this policy for good?'), repair: say('Delete this repair for good?'), worker: say('Delete this worker for good?'),
};

/** Asks once more in place, so nothing is deleted by a stray click. */
export function DeleteButton({ what, onDelete }: { what: keyof typeof SURE; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <span className="sure">
      {t(SURE[what])}
      <button type="button" className="danger" onClick={onDelete}>{t('Delete')}</button>
      <button type="button" className="quiet" onClick={() => setSure(false)}>{t('Keep')}</button>
    </span>
  ) : (
    <button type="button" className="quiet" onClick={() => setSure(true)}>{t('Delete')}</button>
  );
}

export function Status({ repair: r }: { repair: Repair }) {
  if (r.status === 'done') return <span className="tag done">{t('Done')}</span>;
  if (r.status === 'review') return <span className="tag review">{t('To check')}</span>;
  if (r.status === 'scheduled' && r.stuck) return <span className="tag urgent">{t('Can’t finish')}</span>;
  if (r.status === 'new' && r.sentBack) return <span className="tag urgent">{t('Still open')}</span>;
  if (r.urgent) return <span className="tag urgent">{t('Urgent')}</span>;
  if (r.status === 'scheduled' && r.scheduledOn && r.scheduledOn < today()) return <span className="tag review">{t('Visit was {day}', { day: showDay(r.scheduledOn, false) })}</span>;
  if (r.status === 'scheduled') return <span className="tag open">{r.scheduledOn ? t('Visit {day}', { day: showDay(r.scheduledOn, false) }) : r.worker ? t('No visit date yet') : t('Needs a worker')}</span>;
  return <span className="tag new">{t('New')}</span>;
}

const alertKind = (id: string) => (id.startsWith('policy') || id.startsWith('uninsured') ? 'insurance' : id.startsWith('repair') ? undefined : 'date');

export function AlertList({ alerts, where }: { alerts: Alert[]; where?: (buildingId: string) => string }) {
  return (
    <ul className="rows">
      {alerts.map((a) => (
        <li key={a.id}>
          <a href={`#${a.href}`}>
            <KindIcon title={a.title} type={a.type} kind={alertKind(a.id)} hot={a.level === 'late'} />
            <span className="grow">
              <b>{titleShown(a.title)}</b>
              <small>{where && a.buildingId && `${where(a.buildingId)}. `}{a.detail}</small>
            </span>
            {a.level === 'late' && <span className="tag urgent">{t('Now')}</span>}
            <ChevronRight className="go" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}

export const Back = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="back" href={`#${href}`}><ArrowLeft /> {children}</a>
);
