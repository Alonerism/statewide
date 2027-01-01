import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, FileUp } from 'lucide-react';
import { addImport, addSendKey, approveImport, dismissImport, listImports, listSendKeys, openImport, revokeSendKey, setImportColumns, setSendKeyAutomatic } from '@/data/store';
import type { ImportChange, ImportField, ImportFile, ImportReview, SendKey } from '@/data/types';
import { money, plural, showDay, toDay } from '@/lib/dates';
import { go } from '@/lib/route';
import { Back, Dialog, Field, Form } from '@/ui/bits';
import { toast } from '@/ui/toast';
import './yardi.css';
import { heard, say, t } from '@/lib/language';

const at = (iso: string) => showDay(toDay(new Date(iso)));
const message = (e: unknown) => (e as Error).message;

/** Loads something when the page opens. Again asks for it once more. */
function useLoaded<T>(load: () => Promise<T>): [T | null, string, () => void, (v: T) => void] {
  const [value, setValue] = useState<T | null>(null);
  const [wrong, setWrong] = useState('');
  const again = useCallback(() => {
    setWrong('');
    load().then(setValue, (e) => setWrong(message(e)));
  }, [load]);
  useEffect(again, [again]);
  return [value, wrong, again, setValue];
}

const outcome = (f: ImportFile) =>
  f.status === 'waiting' ? t('Look it over')
    : f.status === 'approved' ? t('{changes} saved by {name}', { changes: plural(f.saved, 'change'), name: f.decidedBy })
      : f.status === 'dismissed' ? t('Not used, {name}', { name: f.decidedBy })
        : t('Nobody decided within 30 days');

export function YardiFiles() {
  const [files, wrong] = useLoaded(listImports);
  const [refused, setRefused] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (file: File) => {
    setBusy(true);
    setRefused('');
    try {
      go(`yardi-${await addImport(file)}`);
    } catch (e) {
      setRefused(message(e));
      setBusy(false);
    }
  };
  return (
    <main className="column">
      <h1>{t('Yardi files')}</h1>
      <p className="facts">{t('Save a property list or rent roll in Yardi as Excel or CSV and add it here. You see what would change before anything is saved.')}</p>
      <div className="photo-input yardi-add">
        <label className="button" htmlFor="yardi-file"><FileUp /> {busy ? t('Reading the file…') : t('Add a Yardi file')}</label>
        <input id="yardi-file" className="hidden" type="file" accept=".xlsx,.csv" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f); }} />
      </div>
      {(refused || wrong) && <p role="alert" className="bad">{refused || wrong}</p>}
      {files && !files.length && <p className="empty">{t('No files yet.')}</p>}
      {files && files.length > 0 && (
        <ul className="rows">
          {files.map((f) => {
            const text = <span className="grow"><b>{f.name}</b><small>{t('{day}, from {name}', { day: at(f.receivedAt), name: f.sentBy })}{f.status !== 'waiting' && `. ${outcome(f)}`}{f.status === 'waiting' && f.held && `. ${heard(f.held)}`}</small></span>;
            return <li key={f.id}>{f.status === 'waiting' ? <a href={`#yardi-${f.id}`}>{text}<span className="tag urgent">{outcome(f)}</span></a> : <div>{text}</div>}</li>;
          })}
        </ul>
      )}
      <Keys />
    </main>
  );
}

/**
 * For an office computer that sends the files by itself. That plan is on hold, so this only shows where a key exists
 * already. To bring it back, drop the line that returns null.
 */
function Keys() {
  const [keys, wrong, again, setKeys] = useLoaded<SendKey[]>(listSendKeys);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [stopping, setStopping] = useState('');
  const [refused, setRefused] = useState('');
  const attempt = async (f: () => Promise<void>) => {
    setRefused('');
    try {
      await f();
      again();
    } catch (e) {
      setRefused(message(e));
      again();
    }
  };
  if (!keys?.length) return null;
  return (
    <details className="keys">
      <summary>{t('Let an office computer send files by itself')}</summary>
      <p className="facts">{t('Each computer gets its own key. A key can only send files in. It can\'t read anything.')}</p>
      {keys && keys.length > 0 && (
        <ul className="rows">
          {keys.map((k) => (
            <li key={k.id}><div className="key">
              <span className="grow"><b>{k.name}</b><small>{!k.active ? t('Stopped') : k.lastUsed ? t('Last sent {day}', { day: at(k.lastUsed) }) : t('Not used yet')}</small></span>
              {k.active && (stopping === k.id
                ? <><button onClick={() => void attempt(async () => { await revokeSendKey(k.id); setStopping(''); })}>{t('Stop it for good')}</button><button className="quiet" onClick={() => setStopping('')}>{t('Keep it')}</button></>
                : <button className="quiet" onClick={() => setStopping(k.id)}>{t('Stop')}</button>)}
              {k.active && <label className="check"><input type="checkbox" checked={k.automatic} onChange={(e) => { const on = e.target.checked; setKeys(keys.map((x) => (x.id === k.id ? { ...x, automatic: on } : x))); void attempt(() => setSendKeyAutomatic(k.id, on)); }} /> <span>{t('Save ordinary changes without asking. Files that look wrong still wait for you.')}</span></label>}
            </div></li>
          ))}
        </ul>
      )}
      <Form submit={t('Make a key')} onSubmit={() => attempt(async () => { setSecret(await addSendKey(name.trim())); setName(''); })}>
        <Field label={t('Which computer?')} required value={name} onChange={setName} />
      </Form>
      {(refused || wrong) && <p role="alert" className="bad">{refused || wrong}</p>}
      {secret && (
        <Dialog title={t('Copy this key now')} onClose={() => setSecret('')}>
          <p>{t('It is shown only once. Keep it on that computer and nowhere else.')}</p>
          <input readOnly aria-label={t('Key')} value={secret} onFocus={(e) => e.target.select()} />
          <button className="primary" onClick={() => void navigator.clipboard.writeText(secret).then(() => toast(t('Key copied')), () => setRefused(t('Select the key and copy it.')))}>{t('Copy the key')}</button>
        </Dialog>
      )}
    </details>
  );
}

export function YardiReview({ id }: { id: string }) {
  const load = useCallback(() => openImport(id), [id]);
  const [review, wrong, again, setReview] = useLoaded<ImportReview>(load);
  const [columns, setColumns] = useState(false);
  if (!review) return <main className="column"><Back href="yardi">{t('Yardi files')}</Back>{wrong ? <p role="alert" className="bad">{wrong}</p> : <p role="status">{t('Reading the file…')}</p>}</main>;
  return (
    <main className={review.confirmed && !columns ? 'column' : undefined}>
      <Back href="yardi">{t('Yardi files')}</Back>
      <h1>{review.file.name}</h1>
      {review.file.held && <p className="note back-note"><b>{t('Not saved by itself:')}</b> {heard(review.file.held)}</p>}
      {review.confirmed && !columns
        ? <Changes key={review.changes.map((c) => c.id).join()} review={review} onColumns={() => setColumns(true)} onStale={again} />
        : <Columns review={review} onDone={(r) => { setReview(r); setColumns(false); }} />}
    </main>
  );
}

const fields: [ImportField, string][] = [
  ['unit', say('Apartment')], ['property', say('Property code')], ['building', say('Building name')], ['address', say('Address')],
  ['tenant', say('Tenant')], ['phone', say('Phone')], ['rent', say('Rent')], ['leaseEndsOn', say('Lease ends')],
];

function Columns({ review, onDone }: { review: ImportReview; onDone: (r: ImportReview) => void }) {
  const [headingRow, setHeadingRow] = useState(review.headingRow);
  const [columns, setColumns] = useState(review.columns);
  const [property, setProperty] = useState(review.property);
  const [wrong, setWrong] = useState('');
  const width = Math.max(1, ...review.rows.map((r) => r.length));
  const holds = (column: number) => fields.find(([f]) => columns[f] === column)?.[0] ?? '';
  const choose = (column: number, field: string) => {
    const next = { ...columns };
    for (const [f] of fields) if (next[f] === column) delete next[f];
    if (field) next[field as ImportField] = column;
    setColumns(next);
  };
  return (
    <>
      <p className="facts">{t('Check what each column holds. You do this once for each kind of report.')}</p>
      <Form submit={t('Show what would change')} onSubmit={async () => {
        setWrong('');
        if (columns.unit === undefined && columns.property === undefined) return setWrong(t('Pick the column with the apartments, or the one with the property codes.'));
        try {
          onDone(await setImportColumns(review.file.id, { headingRow, columns, property: columns.property === undefined ? property.trim() : '' }));
        } catch (e) {
          setWrong(message(e));
        }
      }}>
        <div className="sheet" tabIndex={0} role="region" aria-label={t('The first rows of the file')}>
          <table>
            <thead>
              <tr>
                {Array.from({ length: width }, (_, c) => (
                  <th key={c}>
                    <select aria-label={t('Column {n}: {heading}', { n: c + 1, heading: review.rows[headingRow]?.[c] || t('no heading') })} className={holds(c) ? 'used' : ''} value={holds(c)} onChange={(e) => choose(c, e.target.value)}>
                      <option value="">{t('Not used')}</option>
                      {fields.map(([f, label]) => <option key={f} value={f}>{t(label)}</option>)}
                    </select>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {review.rows.map((row, r) => (
                <tr key={r} className={r === headingRow ? 'headings' : r < headingRow ? 'above' : ''}>
                  {Array.from({ length: width }, (_, c) => <td key={c}>{row[c]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="two">
          <Field label={t('Which row has the headings?')} value={String(headingRow)} onChange={(v) => setHeadingRow(Number(v))}
            options={review.rows.map((row, r) => ({ value: String(r), label: t('Row {n}: {words}', { n: r + 1, words: row.filter(Boolean).slice(0, 3).join(', ') || t('empty') }) }))} />
          {columns.unit !== undefined && columns.property === undefined && !review.titled && <Field label={t('Property code in Yardi')} required value={property} onChange={setProperty} hint={t('No column has it, so the whole file counts as this one building.')} />}
        </div>
        {columns.unit === undefined && <p className="facts">{t('No column has apartments, so this file only adds buildings.')}</p>}
        {wrong && <p role="alert" className="bad">{wrong}</p>}
      </Form>
    </>
  );
}

const names = { address: say('Address'), apartments: say('Apartments'), tenant: say('Tenant'), phone: say('Phone'), rent: say('Rent'), leaseEndsOn: say('Lease ends') };
const shown = (field: keyof typeof names, value: string) => (!value ? t('empty') : field === 'rent' ? money(Number(value)) : field === 'leaseEndsOn' ? showDay(value) : value);

function Changes({ review, onColumns, onStale }: { review: ImportReview; onColumns: () => void; onStale: () => void }) {
  const real = review.changes.filter((c) => c.kind !== 'missing');
  const missing = review.changes.filter((c) => c.kind === 'missing');
  // What someone typed in after the day of this report is probably right, so the file doesn't replace it by itself.
  const [off, setOff] = useState<string[]>(() => real.filter((c) => c.byHand).map((c) => c.id));
  const [wrong, setWrong] = useState('');
  const [sure, setSure] = useState(false);
  const ticked = real.filter((c) => !off.includes(c.id)).map((c) => c.id);
  const buildings = [...new Set(real.map((c) => c.buildingName))];
  const flip = (ids: string[], on: boolean) => setOff(on ? off.filter((x) => !ids.includes(x)) : [...new Set([...off, ...ids])]);
  const finish = async (act: () => Promise<unknown>, said: string) => {
    setWrong('');
    try {
      await act();
      toast(said);
      go('yardi');
    } catch (e) {
      setWrong(message(e));
    }
  };
  const row = (c: ImportChange) => (
    <li key={c.id}>
      <label>
        <input type="checkbox" checked={!off.includes(c.id)} onChange={(e) => flip([c.id], e.target.checked)} />
        <span className="grow">
          <b>{c.kind === 'building' ? t('New building') : t(c.kind === 'unit' ? 'Apt {label} (new)' : 'Apt {label}', { label: c.label ?? '' })}</b>
          {c.fields.filter((f) => !(c.kind === 'building' && f.field === 'address' && f.to === c.buildingName)).map((f) => (
            <small key={f.field}>{t(names[f.field])}: {c.kind === 'changed' && <><s>{shown(f.field, f.from)}</s> <ArrowRight aria-label={t('becomes')} /> </>}<b>{shown(f.field, f.to)}</b></small>
          ))}
          {c.byHand && <small className="bad">{t('Someone changed this apartment in StateWide on {day}, after this report. Tick it only if the report is right.', { day: showDay(c.byHand) })}</small>}
        </span>
      </label>
    </li>
  );
  return (
    <>
      <p className="facts">{[real.length ? t('{changes} to look over.', { changes: plural(real.length, 'change') }) : t('Nothing to change.'), review.same > 0 && t('{apartments} the same in both.', { apartments: plural(review.same, 'apartment') }), review.asOf && t('The report is from {day}.', { day: showDay(review.asOf) })].filter(Boolean).join(' ')}</p>
      {review.newerSaved && <p className="note back-note" role="alert"><b>{t('This report is older than one you already saved, from {day}.', { day: showDay(review.newerSaved) })}</b> {t('Saving it would bring back earlier tenants and rents.')}</p>}
      {review.warnings.length > 0 && (
        <div className="note back-note"><b>{t('Not everything could be read')}</b><ul>{review.warnings.map((w) => <li key={w}>{heard(w)}</li>)}</ul></div>
      )}
      <Form submit={real.length ? t('Save {changes}', { changes: plural(ticked.length, 'change') }) : t('Done with this file')} busy={real.length && !ticked.length ? t('Nothing ticked') : ''}
        onSubmit={() => finish(() => approveImport(review.file.id, ticked), real.length ? t('{changes} saved', { changes: plural(ticked.length, 'change') }) : t('Done'))}
        aside={real.length > 0 && (sure
          ? <><button type="button" onClick={() => void finish(() => dismissImport(review.file.id), t('Nothing was saved'))}>{t('Yes, save nothing')}</button><button type="button" className="quiet" onClick={() => setSure(false)}>{t('Go back')}</button></>
          : <button type="button" className="quiet" onClick={() => setSure(true)}>{t('Don\'t use this file')}</button>)}>
        {buildings.map((name) => {
          const list = real.filter((c) => c.buildingName === name);
          const ids = list.map((c) => c.id);
          const on = ids.filter((x) => !off.includes(x)).length;
          return (
            <details key={name} className="import-building" open={real.length <= 40}>
              <summary>
                <input type="checkbox" aria-label={t('All of {name}', { name })} checked={on === ids.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < ids.length; }} onChange={(e) => flip(ids, e.target.checked)} />
                <b>{name}</b> <small>{on === ids.length ? plural(on, 'change') : t('{n} of {all}', { n: on, all: ids.length })}</small>
              </summary>
              <ul className="rows ticks">{list.map(row)}</ul>
            </details>
          );
        })}
        {missing.length > 0 && (
          <details>
            <summary>{t('{apartments} in StateWide but not in this file', { apartments: plural(missing.length, 'apartment') })}</summary>
            <p>{missing.map((c) => t('{building}, apt {label}', { building: c.buildingName, label: c.label ?? '' })).join('; ')}. {t('They stay as they are.')}</p>
          </details>
        )}
        {wrong && <p role="alert" className="bad">{wrong} <button type="button" onClick={onStale}>{t('Open it again')}</button></p>}
      </Form>
      <button className="quiet" onClick={onColumns}>{t('Columns look wrong?')}</button>
    </>
  );
}

/** How many files wait for the office. Checked when the page changes. */
export function useWaitingFiles(route: string, on: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (on) listImports().then((all) => setN(all.filter((f) => f.status === 'waiting').length), () => undefined);
  }, [route, on]);
  return n;
}
