import { useState } from 'react';
import { deletePolicy, savePolicy } from '@/data/store';
import type { Data, Policy } from '@/data/types';
import { addMonths, today } from '@/lib/dates';
import { changes, earlierDraft, POLICY_KINDS, renewalDraft } from '@/lib/insurance';
import { DeleteButton, Dialog, Field, Form, num } from './bits';
import { DocumentInput } from './Documents';

export type PolicyTask =
  | { do: 'add'; kind?: string }
  | { do: 'edit' | 'renew' | 'earlier'; policy: Policy };


/** Adds, edits or renews a policy, or fills in the year before it. Renewing keeps the old one in the history. */
export function PolicyForm({ data, buildingId, task, onClose }: { data: Data; buildingId?: string; task: PolicyTask; onClose: () => void }) {
  const from = task.do === 'add' ? null : task.policy;
  const start = task.do === 'renew' ? renewalDraft(task.policy) : task.do === 'earlier' ? earlierDraft(task.policy) : from;
  const [building, setBuilding] = useState(buildingId ?? '');
  const [kind, setKind] = useState(start?.kind ?? (task.do === 'add' ? task.kind : undefined) ?? 'Property');
  const [company, setCompany] = useState(start?.company ?? '');
  const [policyNumber, setPolicyNumber] = useState(start?.policyNumber ?? '');
  const [contact, setContact] = useState(start?.contact ?? '');
  const [premium, setPremium] = useState(start?.premium?.toString() ?? '');
  const [limit, setLimit] = useState(start?.limit?.toString() ?? '');
  const [deductible, setDeductible] = useState(start?.deductible?.toString() ?? '');
  const [startsOn, setStartsOn] = useState(start?.startsOn ?? today());
  const [endsOn, setEndsOn] = useState(start?.endsOn ?? addMonths(today(), 12));
  const [notes, setNotes] = useState(start?.notes ?? '');
  const [files, setFiles] = useState(start?.files ?? []);
  const [was] = useState(task.do === 'edit' ? task.policy : undefined);

  const agents = [...new Set(data.policies.map((p) => p.contact).filter(Boolean))].sort();

  const terms = { company, premium: num(premium), limit: num(limit), deductible: num(deductible), startsOn };
  const different = task.do === 'renew' && startsOn ? changes(task.policy, terms) : [];
  const [title, submit] = {
    add: ['Add a policy', 'Add policy'],
    edit: ['Edit policy', 'Save changes'],
    renew: [`Renew ${kind.toLowerCase()} insurance`, 'Save renewal'],
    earlier: ['Add an earlier year', 'Add to history'],
  }[task.do];

  const save = () => {
    savePolicy({
      ...terms, id: task.do === 'edit' ? task.policy.id : undefined, buildingId: building, kind: kind.trim(), company: company.trim(),
      policyNumber: policyNumber.trim(), contact: contact.trim(), endsOn, notes: notes.trim(), files,
      renewedById: start?.renewedById ?? null, renewalStartedOn: start?.renewalStartedOn ?? null, closedOn: start?.closedOn ?? null,
    }, task.do === 'renew' ? task.policy.id : undefined, was);
    onClose();
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <Form submit={submit} onSubmit={save}
        aside={task.do === 'edit' && <DeleteButton what="policy" onDelete={() => { deletePolicy(task.policy.id); onClose(); }} />}>
        {!buildingId && (
          <Field label="Building" required value={building} onChange={setBuilding}
            options={[{ value: '', label: 'Choose' }, ...data.buildings.map((b) => ({ value: b.id, label: b.name }))]} />
        )}
        <div className="two">
          <Field label="Type" required value={kind} onChange={setKind} suggestions={POLICY_KINDS} />
          <Field label="Insurance company" required value={company} onChange={setCompany} autoFocus={!start} />
        </div>
        <div className="three">
          <Field label="Starts" type="date" required value={startsOn} onChange={setStartsOn} />
          <Field label="Ends" type="date" required min={startsOn} value={endsOn} onChange={setEndsOn} />
          <Field label="Yearly cost" type="number" value={premium} onChange={setPremium} />
        </div>
        <div className="two">
          <Field label="Pays up to" type="number" value={limit} onChange={setLimit} />
          <Field label="Deductible" type="number" value={deductible} onChange={setDeductible} />
          <Field label="Policy number" value={policyNumber} onChange={setPolicyNumber} />
          <Field label="Agent" value={contact} onChange={setContact} hint="Name, then phone." suggestions={agents} />
        </div>
        {different.length > 0 && (
          <div className="note changes" role="status">
            <b>What changes</b>
            <ul>{different.map((c) => <li key={c.text} className={c.better === false ? 'bad' : undefined}>{c.text}</li>)}</ul>
          </div>
        )}
        <DocumentInput files={files} onChange={setFiles} />
        <Field label="Notes" rows={2} value={notes} onChange={setNotes} />
      </Form>
    </Dialog>
  );
}
