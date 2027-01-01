import { useId, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { openPaper } from '@/data/papers';
import { deletePolicy, savePolicy } from '@/data/store';
import type { CoverLine, Data, Policy, PolicyFile } from '@/data/types';
import { addMonths, daysBetween, plural, showDay, today } from '@/lib/dates';
import { caveatsIn, type Caveat } from '@/lib/caveats';
import { changes, currentPolicies, earlierDraft, POLICY_KINDS, renewalDraft, savedKind } from '@/lib/insurance';
import { byName, codeName } from '@/lib/logic';
import { isScan, type Paper } from '@/lib/paper';
import { readPdf, UnreadablePdf } from '@/lib/pdf';
import { COVER_NAMES, readPolicy, type PolicyField, type PolicyReading } from '@/lib/readPolicy';
import { DeleteButton, Dialog, Field, Form, num } from './bits';
import { CaveatRows } from './Caveats';
import { DocumentInput, takePapers } from './Documents';
import { PaperView } from './PaperView';
import { t } from '@/lib/language';

export type PolicyTask =
  | { do: 'add'; kind?: string }
  | { do: 'edit' | 'renew' | 'earlier'; policy: Policy };

type Values = Record<PolicyField, string>;
type Outcome = 'read' | 'nothing' | 'scan' | 'picture' | 'locked';
interface Row { name: string; pays: 'amount' | 'included' | 'no'; amount: string; more: string }

const FIELDS: PolicyField[] = ['buildingId', 'kind', 'company', 'startsOn', 'endsOn', 'premium', 'limit', 'deductible', 'policyNumber', 'contact', 'insured', 'lender'];
/** On a renewal these belong to the new paper. Last year's would look right and be wrong. */
const NEW_EACH_YEAR: PolicyField[] = ['startsOn', 'endsOn', 'premium', 'limit', 'deductible', 'policyNumber'];
const rowOf = (c: CoverLine): Row => ({ name: t(c.name), pays: !c.covered ? 'no' : c.amount === null ? 'included' : 'amount', amount: commas(c.amount), more: c.more ?? '' });
const savedCover = (shown: string) => COVER_NAMES.find((c) => t(c).toLowerCase() === shown.trim().toLowerCase()) ?? shown.trim();

/** Large amounts are easier to check with their commas. */
const commas = (n: number | null | undefined) => n?.toLocaleString('en-US', { maximumFractionDigits: 2 }) ?? '';
const MONEY: PolicyField[] = ['premium', 'limit', 'deductible'];

/** The big way in: pick or drop the paper, and StateWide reads it. */
function PaperDrop({ slim, busy, onPick }: { slim?: boolean; busy: boolean; onPick: (f: File[]) => void }) {
  const id = useId();
  const [over, setOver] = useState(false);
  return (
    <div className={`paper-drop ${slim ? 'slim' : ''} ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) onPick([...e.dataTransfer.files]); }}>
      <FileUp aria-hidden />
      {slim && <p>{t('Add the new policy, and the details below fill in by themselves.')}</p>}
      <label className="button" htmlFor={id}>{busy ? t('Reading the document…') : t('Add a policy document')}</label>
      <input id={id} className="hidden" type="file" accept="application/pdf,image/*" multiple disabled={busy} onChange={(e) => { onPick([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {!slim && <p role="status">{t('Pick the PDF from the insurance company, or drop it here. StateWide reads it and fills in the details. You check them before saving.')}</p>}
    </div>
  );
}

/** Adds, edits or renews a policy, or fills in the year before it. Renewing keeps the old one in the history. */
export function PolicyForm({ data, buildingId, task, onClose }: { data: Data; buildingId?: string; task: PolicyTask; onClose: () => void }) {
  const from = task.do === 'add' ? null : task.policy;
  const start = task.do === 'renew' ? renewalDraft(task.policy) : task.do === 'earlier' ? earlierDraft(task.policy) : from;
  const [v, setV] = useState<Values>({
    buildingId: buildingId ?? '', kind: t(start?.kind ?? (task.do === 'add' ? task.kind : undefined) ?? 'Property'), company: start?.company ?? '', policyNumber: start?.policyNumber ?? '',
    contact: start?.contact ?? '', premium: commas(start?.premium), limit: commas(start?.limit), deductible: commas(start?.deductible),
    startsOn: start?.startsOn ?? today(), endsOn: start?.endsOn ?? addMonths(today(), 12), insured: start?.insured ?? '', lender: start?.lender ?? '',
  });
  const [rows, setRows] = useState<Row[]>((start?.covers ?? []).map(rowOf));
  const [caveats, setCaveats] = useState<string[]>(start?.caveats ?? []);
  const [finePrint, setFinePrint] = useState<Caveat[]>([]);
  const [notes, setNotes] = useState(start?.notes ?? '');
  const [files, setFiles] = useState<PolicyFile[]>(start?.files ?? []);
  const [was] = useState(task.do === 'edit' ? task.policy : undefined);
  const [asking, setAsking] = useState(task.do === 'add');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reading, setReading] = useState<PolicyReading | null>(null);
  const [shown, setShown] = useState<{ file: PolicyFile; page: number } | null>(null);
  /** Fields that somebody typed in after the paper was read. They need no remark any more. */
  const [own, setOwn] = useState<PolicyField[]>([]);
  const [replaces, setReplaces] = useState<boolean | null>(null);

  const set = (field: PolicyField) => (value: string) => {
    setV((all) => ({ ...all, [field]: value }));
    setOwn((all) => [...all, field]);
  };

  const pick = async (picked: File[]) => {
    if (!picked.length) return;
    setBusy(true);
    const taken = await takePapers(picked);
    let bad = taken.problem;
    const good: PolicyFile[] = [];
    let best: { paper: Paper; file: PolicyFile } | null = null;
    let why: Outcome = 'picture';
    for (const file of taken.files) {
      if (file.url.startsWith('data:application/pdf')) {
        try {
          const paper = await readPdf(new Uint8Array(await (await openPaper(file)).arrayBuffer()));
          if (isScan(paper)) why = 'scan';
          else best ??= { paper, file };
        } catch (e) {
          if (!(e instanceof UnreadablePdf) || e.problem === 'broken') {
            bad ||= t('{name} could not be opened. It may be damaged. Ask for it again.', { name: file.name });
            continue;
          }
          why = 'locked';
        }
      }
      good.push(file);
    }
    setProblem(bad);
    setBusy(false);
    if (!good.length) return;
    setFiles((all) => [...all, ...good]);
    setAsking(false);
    setShown({ file: best?.file ?? good[0], page: 1 });
    // Today's date would look as if it had been read.
    const unknown = () => { if (task.do === 'add') setV((all) => ({ ...all, startsOn: '', endsOn: '' })); };
    if (!best) { unknown(); return void setOutcome(why); }
    const read = readPolicy(best.paper, data);
    setFinePrint(caveatsIn(best.paper));
    // The building or kind that was picked before stays. The paper is then only a second opinion.
    if (buildingId) { delete read.found.buildingId; delete read.why.buildingId; }
    const any = Object.keys(read.found).length > 0;
    setOutcome(any ? 'read' : 'nothing');
    if (!any) return unknown();
    setReading(read);
    setOwn([]);
    setV((all) => Object.fromEntries(FIELDS.map((f) => {
      const value = read.found[f]?.value;
      const keeps = f === 'buildingId' ? Boolean(buildingId) : task.do === 'renew' ? !NEW_EACH_YEAR.includes(f) : f === 'kind' && task.do === 'add' && Boolean(task.kind);
      return [f, value !== undefined ? (f === 'kind' ? t(value) : MONEY.includes(f) ? commas(Number(value)) : value) : keeps ? all[f] : ''];
    })) as Values);
    if (read.covers.length) setRows(read.covers.map(rowOf));
  };

  /** What to say below a field, once a paper was read. */
  const remark = (f: PolicyField): { tone: string; hint?: string } => {
    if (!reading || own.includes(f) || (f === 'buildingId' && buildingId)) return { tone: '' };
    const got = reading.found[f];
    if (got) return { tone: 'from-paper', hint: t('Page {n}: “{text}”', { n: got.page, text: got.quote }) };
    return { tone: 'not-in-paper', hint: reading.why[f] ?? (v[f] ? t('Not found in the document. This is from before.') : t('Not found in the document.')) };
  };
  const field = (f: PolicyField, props: Omit<Parameters<typeof Field>[0], 'value' | 'onChange'>) => {
    const { tone, hint } = remark(f);
    return <div className={tone} onFocus={() => { const got = reading?.found[f]; if (got) setShown((s) => s && { ...s, page: got.page }); }}><Field {...props} hint={hint ?? props.hint} value={v[f]} onChange={set(f)} /></div>;
  };

  const agents = [...new Set(data.policies.map((p) => p.contact).filter(Boolean))].sort();
  const terms = { company: v.company.trim(), premium: num(v.premium), limit: num(v.limit), deductible: num(v.deductible), startsOn: v.startsOn };
  const kind = savedKind(v.kind);

  // A new paper for something that is already insured is nearly always the renewal, or the same paper again.
  const same = task.do !== 'add' || !v.buildingId ? [] : currentPolicies(data, v.buildingId).filter((p) => p.kind.toLowerCase() === kind.toLowerCase());
  const twin = task.do === 'add' && data.policies.find((p) => p.buildingId === v.buildingId && p.policyNumber && p.policyNumber === v.policyNumber.trim() && p.endsOn === v.endsOn);
  const old = twin ? undefined : same.find((p) => v.endsOn > p.endsOn);
  const renews = old && (replaces ?? (Boolean(v.startsOn) && daysBetween(old.endsOn, v.startsOn) >= -45));
  const before = task.do === 'renew' ? task.policy : renews ? old : undefined;
  const different = before && v.startsOn ? changes(before, terms) : [];
  const [title, submit] = {
    add: [t('Add a policy'), t('Add policy')],
    edit: [t('Edit policy'), t('Save changes')],
    renew: [t('Renew {kind} insurance', { kind: v.kind.toLowerCase() }), t('Save renewal')],
    earlier: [t('Add an earlier year'), t('Add to history')],
  }[task.do];

  const save = () => {
    savePolicy({
      ...terms, id: task.do === 'edit' ? task.policy.id : undefined, buildingId: v.buildingId, kind,
      policyNumber: v.policyNumber.trim(), contact: v.contact.trim(), endsOn: v.endsOn, insured: v.insured.trim(), lender: v.lender.trim(), notes: notes.trim(), files,
      covers: rows.filter((r) => r.name.trim()).map((r) => ({ name: savedCover(r.name), amount: r.pays === 'amount' ? num(r.amount) : null, covered: r.pays !== 'no', ...(r.pays !== 'no' && r.more.trim() && { more: r.more.trim() }) })),
      caveats: caveats.map((c) => c.trim()).filter(Boolean),
      renewedById: start?.renewedById ?? null, renewalStartedOn: start?.renewalStartedOn ?? null, closedOn: start?.closedOn ?? null,
    }, before?.id, was);
    onClose();
  };

  if (asking)
    return (
      <Dialog title={title} onClose={onClose}>
        <div className="paper-start">
          <PaperDrop busy={busy} onPick={(f) => void pick(f)} />
          {problem && <p role="alert" className="bad">{problem}</p>}
          <button type="button" className="quiet" disabled={busy} onClick={() => setAsking(false)}>{t('No document? Type it in')}</button>
        </div>
      </Dialog>
    );

  const said = outcome && {
    read: reading && t('StateWide filled in {n} from the document. Check them against it before you save.', { n: plural(Object.keys(reading.found).length, 'detail') }),
    nothing: t('StateWide could not find the details of a policy in this document. It stays with the policy. Please type them in.'),
    scan: t('This document is a scan, a picture of the pages, so StateWide can’t read the words in it. It stays with the policy. Please type in the details, or ask the agent for the original PDF.'),
    picture: t('StateWide can’t read the words in a picture. It stays with the policy. Please type in the details, or ask the agent for the original PDF.'),
    locked: t('This document needs a password, so StateWide can’t read it. It stays with the policy. Please type in the details, or ask the agent for one without a password.'),
  }[outcome];
  const unread = reading ? FIELDS.filter((f) => remark(f).tone === 'not-in-paper').length : 0;

  const form = (
    <Form submit={submit} onSubmit={save} busy={busy ? t('Reading the document…') : ''}
      aside={task.do === 'edit' && <DeleteButton what="policy" onDelete={() => { deletePolicy(task.policy.id); onClose(); }} />}>
      {task.do === 'renew' && !outcome && <PaperDrop slim busy={busy} onPick={(f) => void pick(f)} />}
      {problem && <p role="alert" className="bad">{problem}</p>}
      {said && <p className={`note paper-result ${outcome === 'read' ? '' : 'none'}`} role="status">{said}{unread > 0 && <> <b className="bad">{t(unread === 1 ? '{n} is marked in orange, because it needs you.' : '{n} are marked in orange, because they need you.', { n: unread })}</b></>}</p>}
      {!buildingId && field('buildingId', { label: t('Building'), required: true, options: [{ value: '', label: t('Choose') }, ...[...data.buildings].sort(byName).map((b) => ({ value: b.id, label: codeName(b) }))] })}
      {twin && <p className="note paper-result none" role="status">{t('This policy is already on file. It has the same number and ends on the same day.')}</p>}
      {old && (
        <label className="check">
          <input type="checkbox" checked={renews} onChange={(e) => setReplaces(e.target.checked)} />
          {t('This renews the policy that ends {day}', { day: showDay(old.endsOn) })}
        </label>
      )}
      <div className="two">
        {field('kind', { label: t('Type'), required: true, suggestions: POLICY_KINDS.map((k) => t(k)) })}
        {field('company', { label: t('Insurance company'), required: true, autoFocus: !start && !outcome })}
        {field('startsOn', { label: t('Starts'), type: 'date', required: true })}
        {field('endsOn', { label: t('Ends'), type: 'date', required: true, min: v.startsOn })}
        {field('premium', { label: t('Yearly cost'), type: 'number' })}
        {field('limit', { label: t('Pays up to'), type: 'number' })}
        {field('deductible', { label: t('Deductible'), type: 'number' })}
        {field('policyNumber', { label: t('Policy number') })}
      </div>
      {field('contact', { label: t('Agent'), hint: t('Name, then phone.'), suggestions: agents })}
      {different.length > 0 && (
        <div className="note changes" role="status">
          <b>{t('What changes')}</b>
          <ul>{different.map((c) => <li key={c.text} className={c.better === false ? 'bad' : undefined}>{c.text}</li>)}</ul>
        </div>
      )}
      <details className="policy-more" open={Boolean(reading) || finePrint.length > 0 || undefined}>
        <summary>{t('What it covers, caveats, owner, lender and notes')}</summary>
        <div>
          <div className="cover-lines">
            {rows.length > 0 && <b>{t('What it covers')}</b>}
            {rows.map((r, i) => {
              const change = (next: Partial<Row>) => setRows(rows.map((x, n) => (n === i ? { ...x, ...next } : x)));
              return (
                <div className="cover-line" key={i}>
                  <input aria-label={t('What is covered')} list="cover-names" value={r.name} onChange={(e) => change({ name: e.target.value })} />
                  <select aria-label={t('How it is covered: {name}', { name: r.name })} value={r.pays} onChange={(e) => change({ pays: e.target.value as Row['pays'] })}>
                    <option value="amount">{t('Pays up to')}</option><option value="included">{t('Included')}</option><option value="no">{t('Not covered')}</option>
                  </select>
                  {r.pays === 'amount' ? <input aria-label={t('Amount for {name}', { name: r.name })} inputMode="decimal" pattern={String.raw`[\s$\d.,]*`} value={r.amount} onChange={(e) => change({ amount: e.target.value })} /> : <span />}
                  <button type="button" className="icon" aria-label={t('Remove {name}', { name: r.name })} onClick={() => setRows(rows.filter((_, n) => n !== i))}><X /></button>
                  {r.pays !== 'no' && <input className="cover-more" aria-label={t('More about {name}', { name: r.name })} placeholder={t('More, such as its own deductible')} maxLength={200} value={r.more} onChange={(e) => change({ more: e.target.value })} />}
                </div>
              );
            })}
            <datalist id="cover-names">{COVER_NAMES.map((c) => <option key={c} value={t(c)} />)}</datalist>
            <button type="button" onClick={() => setRows([...rows, { name: '', pays: 'amount', amount: '', more: '' }])}>{t('Add something it covers')}</button>
          </div>
          <CaveatRows list={caveats} found={finePrint} onChange={setCaveats} onPage={(page) => setShown((s) => s && { ...s, page })} />
          <div className="two">
            {field('insured', { label: t('In the name of') })}
            {field('lender', { label: t('Lender') })}
          </div>
          <Field label={t('Notes')} rows={2} value={notes} onChange={setNotes} />
        </div>
      </details>
      <DocumentInput files={files} onChange={setFiles} />
    </Form>
  );
  return (
    <Dialog title={title} onClose={onClose} wide={Boolean(shown)}>
      {shown ? <div className="beside-paper"><PaperView file={shown.file} page={shown.page} />{form}</div> : form}
    </Dialog>
  );
}
