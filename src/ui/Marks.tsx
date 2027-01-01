import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteMarkKind, removeMark, restoreMark, saveMark, saveMarkKind } from '@/data/store';
import type { Data, MarkKind, Unit, UnitMark } from '@/data/types';
import { showDay } from '@/lib/dates';
import { t } from '@/lib/language';
import { colorOf, freeColor, MARK_COLORS, markKinds, marksOf } from '@/lib/marks';
import { Field, Form } from './bits';
import './marks.css';

export const MarkTag = ({ kind }: { kind: MarkKind }) => {
  const { fill, ink } = colorOf(kind);
  return <span className="tag mark-tag" style={{ background: fill, color: ink }}>{t(kind.name)}</span>;
};

/** Name and color of a mark. */
function KindForm({ data, kind, onDone }: { data: Data; kind?: MarkKind; onDone: (id: string | null) => void }) {
  const kinds = markKinds(data);
  const [name, setName] = useState(kind ? t(kind.name) : '');
  const [color, setColor] = useState(kind?.color ?? freeColor(kinds));
  const [twice, setTwice] = useState(false);
  const used = kind && data.units.some((u) => u.marks?.some((m) => m.kindId === kind.id));
  return (
    <Form submit={t(kind ? 'Save changes' : 'Add to the list')} aside={
      <span className="acts">
        {kind && !used && <button type="button" className="quiet" onClick={() => { deleteMarkKind(kind.id); onDone(null); }}><Trash2 /> {t('Take off the list')}</button>}
        <button type="button" className="quiet" onClick={() => onDone(null)}>{t('Cancel')}</button>
      </span>
    } onSubmit={() => {
      const clean = name.trim();
      if (kinds.some((k) => k.id !== kind?.id && [k.name, t(k.name)].some((n) => n.toLowerCase() === clean.toLowerCase()))) return setTwice(true);
      onDone(saveMarkKind({ id: kind?.id, name: kind && clean === t(kind.name) ? kind.name : clean, color }));
    }}>
      <Field label={t('Name of the mark')} value={name} onChange={(v) => { setName(v); setTwice(false); }} required maxLength={40} autoFocus />
      {twice && <p className="bad" role="alert">{t('There is already a mark with this name.')}</p>}
      <fieldset>
        <legend>{t('Color')}</legend>
        <div className="swatches">
          {MARK_COLORS.map((c, i) => <button key={c.name} type="button" aria-label={t(c.name)} title={t(c.name)} aria-pressed={color === i} style={{ background: c.fill }} onClick={() => setColor(i)} />)}
        </div>
      </fieldset>
      {used && <small>{t('Every apartment with this mark changes with it.')}</small>}
    </Form>
  );
}

/** What the office says about an apartment, and why. */
export function Marks({ data, unit, onTyping }: { data: Data; unit: Unit; onTyping?: (typing: boolean) => void }) {
  const [draft, setDraft] = useState<{ id?: string; kindId: string; reason: string } | null>(null);
  const [kind, setKind] = useState<MarkKind | 'new' | null>(null);
  const [tidy, setTidy] = useState(false);
  const [gone, setGone] = useState<UnitMark | null>(null);
  const mine = marksOf(data, unit);
  const kinds = markKinds(data);
  const takeOff = ({ id, kindId, reason, by, on, tenant }: UnitMark) => {
    removeMark(unit.id, id);
    setGone({ id, kindId, reason, by, on, tenant });
  };
  const typing = !!draft && draft.reason.trim() !== (mine.find((m) => m.id === draft.id)?.reason ?? '');
  useEffect(() => onTyping?.(typing), [onTyping, typing]);

  /** A box that is on opens its reason again. One that is off asks for it. */
  const press = (k: MarkKind) => {
    if (tidy) return setKind(k);
    const on = mine.find((m) => m.kindId === k.id);
    setKind(null);
    setDraft(draft?.kindId === k.id ? null : on ? { id: on.id, kindId: k.id, reason: on.reason } : { kindId: k.id, reason: draft && !draft.id ? draft.reason : '' });
  };
  const picked = kinds.find((k) => k.id === draft?.kindId);

  return (
    <section className="marks" aria-label={t('Marks')}>
      <h3>{t(tidy ? 'Which one do you want to change?' : 'Marks')}<button type="button" className="quiet" onClick={() => { setTidy(!tidy); setKind(null); setDraft(null); }}>{t(tidy ? 'Done' : 'Edit the list')}</button></h3>
      <div className="mark-boxes" role="group" aria-label={t('Marks to pick from')}>
        {kinds.map((k) => {
          const on = mine.some((m) => m.kindId === k.id);
          const { fill, ink } = colorOf(k);
          return (
            <button key={k.id} type="button" aria-pressed={tidy ? undefined : on} className={!tidy && draft?.kindId === k.id ? 'is-picked' : ''} style={{ '--box': fill, '--box-ink': ink } as React.CSSProperties} onClick={() => press(k)}>
              <span>{t(k.name)}</span><i aria-hidden>{tidy ? <Pencil /> : on && <Check />}</i>
            </button>
          );
        })}
        <button type="button" className="one-more" onClick={() => { setDraft(null); setKind('new'); }}><span>{t('New mark')}</span><i aria-hidden><Plus /></i></button>
      </div>
      {kind ? (
        <div className="card"><KindForm key={kind === 'new' ? 'new' : kind.id} data={data} kind={kind === 'new' ? undefined : kind} onDone={(id) => {
          if (id && kind === 'new') setDraft({ reason: '', kindId: id });
          setKind(null);
          setTidy(false);
        }} /></div>
      ) : draft && picked && (
        <div className="card">
          <Form key={draft.id ?? draft.kindId} submit={t(draft.id ? 'Save changes' : 'Save the mark')} aside={<button type="button" className="quiet" onClick={() => setDraft(null)}>{t('Cancel')}</button>} onSubmit={() => {
            setGone(null);
            saveMark(unit, { ...draft, reason: draft.reason.trim() });
            setDraft(null);
          }}>
            <Field label={`${t(picked.name)}: ${t('Why?')}`} rows={2} required autoFocus value={draft.reason} onChange={(reason) => setDraft({ ...draft, reason })} hint={t('What happened, and when. Only the office sees this.')} />
          </Form>
        </div>
      )}
      {mine.filter((m) => m.id !== draft?.id).map((m) => (
        <div className="marking" key={m.id} style={{ borderColor: colorOf(m.kind).fill }}>
          <div className="grow">
            <MarkTag kind={m.kind} />
            <p>{m.reason}</p>
            <small>{t(m.by)}, {showDay(m.on)}{m.tenant && m.tenant !== unit.tenant ? `, ${t('when {name} lived here', { name: m.tenant })}` : ''}</small>
          </div>
          <span className="acts">
            <button className="quiet" aria-label={t('Change {mark}', { mark: t(m.kind.name) })} onClick={() => { setKind(null); setTidy(false); setDraft({ id: m.id, kindId: m.kindId, reason: m.reason }); }}><Pencil /></button>
            <button className="quiet" aria-label={t('Take off {mark}', { mark: t(m.kind.name) })} onClick={() => takeOff(m)}><Trash2 /></button>
          </span>
        </div>
      ))}
      {gone && <div className="marking gone" role="status">{t('Mark taken off')}<button onClick={() => { restoreMark(unit.id, gone); setGone(null); }}>{t('Undo')}</button></div>}
    </section>
  );
}
