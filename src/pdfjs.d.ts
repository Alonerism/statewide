// The smaller builds come without types of their own.
declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' { export * from 'pdfjs-dist'; }
declare module 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' { export const WorkerMessageHandler: unknown; }
