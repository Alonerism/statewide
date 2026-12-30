import { useId, useState } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import type { PolicyFile } from '@/data/types';
import { today } from '@/lib/dates';
import { Dialog } from './bits';

const MAX_MB = 10;

const read = (file: File) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });

export function DocumentLink({ file }: { file: PolicyFile }) {
  const [open, setOpen] = useState(false);
  if (file.url.startsWith('data:image/'))
    return (
      <>
        <button type="button" className="doc" onClick={() => setOpen(true)}><FileText aria-hidden /> {file.name}</button>
        {open && <Dialog title={file.name} onClose={() => setOpen(false)}><img className="full" src={file.url} alt={file.name} /></Dialog>}
      </>
    );
  return <a className="doc" href={file.url} download={file.name}><FileText aria-hidden /> {file.name}</a>;
}

export function DocumentInput({ files, onChange }: { files: PolicyFile[]; onChange: (f: PolicyFile[]) => void }) {
  const id = useId();
  const [problem, setProblem] = useState('');
  const add = async (picked: File[]) => {
    const added: PolicyFile[] = [];
    const bad: string[] = [];
    for (const f of picked) {
      const right = f.type === 'application/pdf' || f.type.startsWith('image/');
      if (!right || f.size > MAX_MB * 1024 * 1024) { bad.push(f.name); continue; }
      try {
        added.push({ id: Math.random().toString(36).slice(2, 10), name: f.name, url: await read(f), on: today() });
      } catch {
        bad.push(f.name);
      }
    }
    setProblem(bad.length ? `Could not add ${bad.join(', ')}. Use a PDF or a picture under ${MAX_MB} MB.` : '');
    if (added.length) onChange([...files, ...added]);
  };
  return (
    <div className="photo-input">
      {files.length > 0 && (
        <ul className="docs">
          {files.map((f) => (
            <li key={f.id}>
              <DocumentLink file={f} />
              <button type="button" className="icon" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((x) => x.id !== f.id))}><X /></button>
            </li>
          ))}
        </ul>
      )}
      <label className="button" htmlFor={id}><Paperclip /> {files.length ? 'Add another document' : 'Add the policy document'}</label>
      <input id={id} className="hidden" type="file" accept="application/pdf,image/*" multiple
        onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {problem && <small role="alert" className="bad">{problem}</small>}
    </div>
  );
}
