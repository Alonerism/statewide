import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, X } from 'lucide-react';
import type { Repair } from '@/data/types';
import type { Alert } from '@/lib/logic';
import { showDay } from '@/lib/dates';
import { KindIcon } from './kind';

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={onClose}><X /></button>
      </header>
      {children}
    </dialog>
  );
}

export function Form({ onSubmit, submit, children, aside }: { onSubmit: () => void; submit: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
      {children}
      <footer>
        <button className="primary">{submit}</button>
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
  autoFocus?: boolean;
};

export function Field({ label, value, onChange, type = 'text', required, hint, rows, options, suggestions, min, autoFocus }: FieldProps) {
  const id = useId();
  const common = { id, value, required, autoFocus, 'aria-describedby': hint ? `${id}-hint` : undefined };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{!required && !options && <span> (optional)</span>}</label>
      {options ? (
        <select {...common} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} type={type} min={type === 'number' ? '0' : min} step={type === 'number' ? '0.01' : undefined}
          list={suggestions ? `${id}-list` : undefined} onChange={(e) => onChange(e.target.value)} />
      )}
      {suggestions && <datalist id={`${id}-list`}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

/** Asks once more in place, so nothing is deleted by a stray click. */
export function DeleteButton({ what, onDelete }: { what: string; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <span className="sure">
      Delete this {what} for good?
      <button type="button" className="danger" onClick={onDelete}>Delete</button>
      <button type="button" className="quiet" onClick={() => setSure(false)}>Keep</button>
    </span>
  ) : (
    <button type="button" className="quiet" onClick={() => setSure(true)}>Delete</button>
  );
}

export function Status({ repair: r }: { repair: Repair }) {
  if (r.status === 'done') return <span className="tag done">Done</span>;
  if (r.status === 'review') return <span className="tag review">Needs your OK</span>;
  if (r.urgent) return <span className="tag urgent">Urgent</span>;
  if (r.status === 'scheduled') return <span className="tag open">{r.scheduledOn ? `Visit ${showDay(r.scheduledOn, false)}` : 'Assigned'}</span>;
  return <span className="tag new">New</span>;
}

const alertKind = (id: string) => (id.startsWith('policy') || id.startsWith('uninsured') ? 'insurance' : id.startsWith('repair') ? undefined : 'date');

export function AlertList({ alerts, where }: { alerts: Alert[]; where?: (buildingId: string) => string }) {
  return (
    <ul className="rows">
      {alerts.map((a) => (
        <li key={a.id}>
          <a href={`#${a.href}`}>
            <KindIcon title={a.title} kind={alertKind(a.id)} hot={a.level === 'late'} />
            <span className="grow">
              <b>{a.title}</b>
              <small>{where && `${where(a.buildingId)}. `}{a.detail}</small>
            </span>
            {a.level === 'late' && <span className="tag urgent">Now</span>}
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
