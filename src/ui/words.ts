import { Fragment, createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { chooseLanguage } from '@/data/store';
import { LANGUAGE_KEY, currentLanguage, onLanguage, showIn, t, type Language } from '@/lib/language';

// Another window, or a phone shown inside this one, changed the language.
addEventListener('storage', (e) => { if (e.key === LANGUAGE_KEY && (e.newValue === '"en"' || e.newValue === '"es"')) showIn(JSON.parse(e.newValue)); });

/** Everything a worker reads on the page of one job. The office's own words, such as the title, stay as they were typed. */
const en = {
  /** For dates. */
  language: 'en' as 'en' | 'es',
  switchTo: 'Español', job: 'Job', urgent: 'Urgent', whole: 'Whole building', apt: 'Apt',
  closed: 'This job is closed', closedMore: 'There is nothing left to do here.',
  thanks: 'Sent. Thank you!', thanksMore: 'The office has your report. You can close this page.', change: 'Change something',
  visit: 'Visit', stillWrong: 'Still wrong', report: 'Your report', firstPhoto: 'Photos help, but you can send without them. They stay on this phone until you send the report.',
  photoBefore: 'Photo before', photoAfter: 'Photo after', more: 'Add more', adding: 'Adding photos…', before: 'Before', after: 'After',
  done: 'What was done?', materials: 'Materials', material: 'Cost ($)', materialHint: '0 if you bought nothing.', receipt: 'Receipt', receiptSent: 'The office has your receipt.', hours: 'Hours', by: 'Done by', notYou: 'Not you?', directions: 'Open in maps',
  send: 'Send to the office', sending: 'Sending…', optional: '(optional)', fill: 'Please fill this in.', number: 'Only a number, such as 1.5 or 1,250',
  missing: 'Still missing', addOrSend: 'Add what you can, or send it like this.', sendAnyway: 'Send anyway', noRoom: 'There is no room to keep these photos. Send this before you close the page.',
  failed: 'Not sent. What you wrote is still here. Go where the signal is better and try again.',
  cantFinish: 'I can’t finish today', why: 'What is missing?', whyHint: 'A part, more time, or nobody home.', tell: 'Tell the office', cancel: 'Cancel',
  told: 'The office knows you could not finish', toldMore: 'Send the report here when it is fixed.',
  opening: 'Opening the job', moment: 'One moment.', noSignal: 'No connection', noSignalMore: 'Go where the signal is better and try again.', again: 'Try again',
  noOpen: 'This job can not be opened', oldLink: 'This link no longer works. Ask the office for a new one.', notNow: 'Something went wrong. Try again in a moment.',
  finished: 'This job is already finished', finishedMore: 'It was closed, or its report was already sent. Call the office if something is still wrong.',
  badPhoto: 'A photo could not be added. Take it again, or pick another one.', photo: 'Photo', remove: 'Remove photo', larger: 'Open larger', close: 'Close',
};
export type Words = typeof en;

const es: Words = {
  language: 'es',
  switchTo: 'English', job: 'Trabajo', urgent: 'Urgente', whole: 'Todo el edificio', apt: 'Apto.',
  closed: 'Este trabajo está cerrado', closedMore: 'Ya no hay nada que hacer aquí.',
  thanks: '¡Enviado, gracias!', thanksMore: 'La oficina ya tiene su reporte. Puede cerrar esta página.', change: 'Cambiar algo',
  visit: 'Visita', stillWrong: 'Todavía falta', report: 'Su reporte', firstPhoto: 'Las fotos ayudan, pero puede enviar sin ellas. Se quedan en este teléfono hasta que envíe el reporte.',
  photoBefore: 'Foto antes', photoAfter: 'Foto después', more: 'Agregar más', adding: 'Agregando fotos…', before: 'Antes', after: 'Después',
  done: '¿Qué se hizo?', materials: 'Materiales', material: 'Costo ($)', materialHint: '0 si no compró nada.', receipt: 'Recibo', receiptSent: 'La oficina ya tiene su recibo.', hours: 'Horas', by: 'Hecho por', notYou: '¿No es usted?', directions: 'Abrir en mapas',
  send: 'Enviar a la oficina', sending: 'Enviando…', optional: '(opcional)', fill: 'Llene este campo.', number: 'Solo un número, como 1.5 o 1,250',
  missing: 'Todavía falta', addOrSend: 'Agregue lo que pueda, o envíelo así.', sendAnyway: 'Enviar así', noRoom: 'No hay espacio para guardar estas fotos. Envíe el reporte antes de cerrar la página.',
  failed: 'No se envió. Lo que escribió sigue aquí. Busque mejor señal e intente otra vez.',
  cantFinish: 'No puedo terminar hoy', why: '¿Qué falta?', whyHint: 'Una pieza, más tiempo, o no había nadie.', tell: 'Avisar a la oficina', cancel: 'Cancelar',
  told: 'La oficina ya sabe que no pudo terminar', toldMore: 'Envíe el reporte aquí cuando esté arreglado.',
  opening: 'Abriendo el trabajo', moment: 'Un momento.', noSignal: 'Sin conexión', noSignalMore: 'Busque mejor señal e intente otra vez.', again: 'Intentar otra vez',
  noOpen: 'No se puede abrir este trabajo', oldLink: 'Este enlace ya no funciona. Pida uno nuevo a la oficina.', notNow: 'Algo salió mal. Intente otra vez en un momento.',
  finished: 'Este trabajo ya está terminado', finishedMore: 'Ya se cerró, o ya se envió el reporte. Llame a la oficina si algo sigue mal.',
  badPhoto: 'No se pudo agregar una foto. Tómela otra vez, o elija otra.', photo: 'Foto', remove: 'Quitar foto', larger: 'Ver más grande', close: 'Cerrar',
};

export type { Language };
export const languages: Record<Language, Words> = { en, es };
/** English everywhere, except where a page says otherwise. */
export const Speech = createContext<Words>(en);
export const useWords = () => useContext(Speech);

/** The language on screen, and how to change it. It is remembered for the person, and on this device. */
export function useLanguage(): [Language, (l: Language) => void] {
  return [useSyncExternalStore(onLanguage, currentLanguage), chooseLanguage];
}

/** Like t(), for a text with a link or bold words in it: rich('Open the {page}', { page: <a href="#check">{t('weekly check')}</a> }). */
export const rich = (text: string, values: Record<string, ReactNode>) =>
  t(text).split(/\{(\w+)\}/).map((part, i) => createElement(Fragment, { key: i }, i % 2 ? values[part] : part));
