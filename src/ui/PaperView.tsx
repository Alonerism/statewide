import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { openPaper } from '@/data/papers';
import type { PolicyFile } from '@/data/types';
import { t } from '@/lib/language';
import { openPdf } from '@/lib/pdf';
import { Dialog } from './bits';
import './paper.css';

type Doc = Awaited<ReturnType<typeof openPdf>>;

/** Shows a policy paper inside StateWide, one page at a time. */
export function PaperView({ file, page = 1 }: { file: PolicyFile; page?: number }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [link, setLink] = useState('');
  const [picture, setPicture] = useState(false);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(page);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => setAt(page), [page]);

  useEffect(() => {
    let gone = false;
    let url = '';
    let opened: Doc | null = null;
    void (async () => {
      try {
        const blob = await openPaper(file);
        if (gone) return;
        url = URL.createObjectURL(blob);
        setLink(url);
        if (blob.type.startsWith('image/')) return setPicture(true);
        opened = await openPdf(new Uint8Array(await blob.arrayBuffer()));
        if (gone) void opened.loadingTask.destroy();
        else setDoc(opened);
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
      void opened?.loadingTask.destroy();
    };
    // The same file never changes its content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.url]);

  useEffect(() => {
    if (!doc || !canvas.current) return;
    let task: { cancel: () => void; promise: Promise<unknown> } | undefined;
    let gone = false;
    void doc.getPage(Math.min(at, doc.numPages)).then((p) => {
      if (gone || !canvas.current) return;
      const view = p.getViewport({ scale: 1400 / p.getViewport({ scale: 1 }).width });
      canvas.current.width = view.width;
      canvas.current.height = view.height;
      task = p.render({ canvas: canvas.current, viewport: view });
      // Turning the page stops the one before, which then complains.
      return task.promise;
    }).catch(() => undefined);
    return () => { gone = true; task?.cancel(); };
  }, [doc, at]);

  return (
    <div className="paper-view">
      <div className="paper-bar">
        {doc && doc.numPages > 1 && (
          <>
            <button type="button" className="icon" aria-label={t('Page before')} disabled={at <= 1} onClick={() => setAt(at - 1)}><ChevronLeft /></button>
            <span>{t('Page {n} of {all}', { n: at, all: doc.numPages })}</span>
            <button type="button" className="icon" aria-label={t('Next page')} disabled={at >= doc.numPages} onClick={() => setAt(at + 1)}><ChevronRight /></button>
          </>
        )}
        {link && <a className="doc" href={link} download={file.name}><Download aria-hidden /> {t('Download')}</a>}
      </div>
      {failed ? <p className="empty">{t('This document can’t be shown here.')}</p>
        : picture ? <img className="full" src={link} alt={file.name} />
          : <canvas ref={canvas} role="img" aria-label={t('Page {n} of {name}', { n: at, name: file.name })} />}
    </div>
  );
}

export const PaperDialog = ({ file, page, onClose }: { file: PolicyFile; page?: number; onClose: () => void }) => (
  <Dialog title={file.name} onClose={onClose} wide><PaperView file={file} page={page} /></Dialog>
);
