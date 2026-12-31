import { createContext, useContext } from 'react';
import { daysBetween, relative, showDay, today } from '@/lib/dates';
import type { Data, Day } from '@/data/types';
import type { Language } from './words';

/** Everything a building manager reads. What people typed stays as they typed it. Shared fields and photos use ./words. */
const en = {
  switchTo: 'Español', signOut: 'Sign out', saving: 'Saving…', back: 'Back', yours: 'Your requests',
  whole: 'Whole building', apt: 'Apt', apartment: 'Apartment', building: 'Building',
  day: (d: Day) => showDay(d, false), ago: (d: Day): string => relative(d),
  // Where a request stands
  done: 'Done', checking: 'Office is checking', isFixed: 'Is it fixed?', stillOpen: 'Still open', visit: (d: Day) => `Visit ${showDay(d, false)}`,
  passed: 'Passed to a worker', sent: 'Sent to office', urgent: 'Urgent',
  // First page
  hi: 'Hi', intro: 'Something broken? Send it with photos and the office takes it from there.', report: 'Report a problem',
  sendingReport: (t: string) => `Sending your report${t && `: ${t}`}. Keep this page open until it is done.`,
  unfinished: (t: string) => `You did not finish your last report${t && `: ${t}`}.`, finish: 'Finish and send it', remove: 'Delete it',
  nothing: 'Nothing is open right now.', fewer: 'Show fewer', all: (n: number) => `Show all ${n}`,
  yes: 'Yes', no: 'No', thanks: 'Thank you',
  // Report
  danger: 'Fire, a gas smell or someone in danger? Get out and call 911 first.', call: (n: string) => `Can’t wait? Call ${n}`,
  noBuilding: 'No building is assigned to you yet. Ask the office to add one.', step: (n: number) => `Step ${n} of 3`,
  where: 'Where is it?', find: 'Type the apartment number', noMatch: (t: string) => `No apartment matches “${t}”.`, shared: 'Whole building or shared area',
  what: 'What is wrong?', common: 'Common problems', words: 'Or say it in a few words', isUrgent: 'Urgent, needs someone today', next: 'Next',
  addPhotos: 'Add photos', morePhotos: 'Add more photos', adding: 'Adding photos…', sending: 'Sending…', send: 'Send to the office', sendBare: 'Send without photos',
  noRoom: 'There is no room to keep these photos. Send the report before you close this page.', details: 'Your report',
  hint: 'When it started, how bad it is, when someone can come in. If another apartment has it too, write that here.',
  bare: 'There is no photo yet. One photo helps the worker bring the right parts.',
  failed: 'Not everything was sent. Your report is still here. Try again, or remove a photo. It will not be sent twice.',
  // Already open in the same place
  openUnit: 'Already open in this apartment', openWhole: 'Already open for the whole building', sentOn: (when: string) => `sent ${when}`, andMore: (n: number) => `and ${n} more`,
  // One request
  has: 'The office has your request.', follow: 'You can follow it here.', onIt: (who: string) => `${who} is on it.`,
  sentDot: 'Sent to the office.', nobody: 'Nobody there has answered yet. You will see here who takes it.', sentAt: (when: string) => `Sent ${when}.`,
  saidYes: 'You said it is fixed. The office will close it.', saidNo: 'You said it is not fixed. Tell the office below what is still wrong.', changeAnswer: 'Change my answer',
  workDone: 'What was done', worker: 'Worker', notes: 'Notes', addNote: 'Add note', stillWrong: 'What is still wrong?', somethingNew: 'Tell the office something new',
  photosSent: 'Photos sent to the office', again: 'It broke again', brokeAgain: (d: Day) => `It broke again. It was fixed ${showDay(d)}.`, finishFirst: 'Finish or delete your last report first',
  takeBack: 'Take this request back?', cancel: 'Cancel it', keep: 'Keep it', cancelled: 'Cancelled', mistake: 'Sent by mistake? Cancel it',
  // Home screen icon
  toHome: 'Put StateWide on my home screen', toHomeTitle: 'Put it on your home screen', close: 'Done',
  iPhone: ['Tap the Share button of your browser.', 'Choose Add to Home Screen, then Add.'], android: ['Open the menu of your browser, usually three dots.', 'Choose Add to Home screen.'],
  openIcon: 'Open the new icon within an hour. If it asks, tap “Open on this phone”.',
};
export type ManagerWords = typeof en;

const es: ManagerWords = {
  switchTo: 'English', signOut: 'Salir', saving: 'Guardando…', back: 'Atrás', yours: 'Sus solicitudes',
  whole: 'Todo el edificio', apt: 'Apto.', apartment: 'Apartamento', building: 'Edificio',
  day: (d) => showDay(d, false, 'es'),
  ago: (d) => { const n = daysBetween(d, today()); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`; },
  done: 'Terminado', checking: 'La oficina lo revisa', isFixed: '¿Quedó arreglado?', stillOpen: 'Sigue abierto', visit: (d) => `Visita: ${showDay(d, false, 'es')}`,
  passed: 'Pasado a un trabajador', sent: 'Enviado a la oficina', urgent: 'Urgente',
  hi: 'Hola,', intro: '¿Algo se descompuso? Mándelo con fotos y la oficina se encarga.', report: 'Reportar un problema',
  sendingReport: (t) => `Enviando su reporte${t && `: ${t}`}. No cierre esta página hasta que termine.`,
  unfinished: (t) => `No terminó su último reporte${t && `: ${t}`}.`, finish: 'Terminar y enviar', remove: 'Borrarlo',
  nothing: 'No hay nada abierto en este momento.', fewer: 'Mostrar menos', all: (n) => `Mostrar todos (${n})`,
  yes: 'Sí', no: 'No', thanks: 'Gracias',
  danger: '¿Fuego, olor a gas o alguien en peligro? Salga y llame primero al 911.', call: (n) => `¿No puede esperar? Llame al ${n}`,
  noBuilding: 'Todavía no tiene un edificio asignado. Pida a la oficina que lo agregue.', step: (n) => `Paso ${n} de 3`,
  where: '¿Dónde es?', find: 'Escriba el número de apartamento', noMatch: (t) => `Ningún apartamento coincide con “${t}”.`, shared: 'Todo el edificio o área común',
  what: '¿Qué pasa?', common: 'Problemas comunes', words: 'O dígalo en pocas palabras', isUrgent: 'Urgente, alguien debe venir hoy', next: 'Siguiente',
  addPhotos: 'Agregar fotos', morePhotos: 'Agregar más fotos', adding: 'Agregando fotos…', sending: 'Enviando…', send: 'Enviar a la oficina', sendBare: 'Enviar sin fotos',
  noRoom: 'No hay espacio para guardar estas fotos. Envíe el reporte antes de cerrar esta página.', details: 'Su reporte',
  hint: 'Cuándo empezó, qué tan grave es y cuándo puede entrar alguien. Si otro apartamento también lo tiene, escríbalo aquí.',
  bare: 'Todavía no hay fotos. Una foto ayuda al trabajador a traer las piezas correctas.',
  failed: 'No se envió todo. Su reporte sigue aquí. Intente otra vez o quite una foto. No se enviará dos veces.',
  openUnit: 'Ya está abierto en este apartamento', openWhole: 'Ya está abierto para todo el edificio', sentOn: (when) => `enviado ${when}`, andMore: (n) => `y ${n} más`,
  has: 'La oficina ya tiene su solicitud.', follow: 'Puede seguirla aquí.', onIt: (who) => `${who} se está encargando.`,
  sentDot: 'Enviado a la oficina.', nobody: 'Todavía nadie ha contestado. Aquí verá quién se encarga.', sentAt: (when) => `Enviado ${when}.`,
  saidYes: 'Usted dijo que quedó arreglado. La oficina lo cerrará.', saidNo: 'Usted dijo que no quedó arreglado. Dígale abajo a la oficina qué falta.', changeAnswer: 'Cambiar mi respuesta',
  workDone: 'Qué se hizo', worker: 'Trabajador', notes: 'Notas', addNote: 'Agregar nota', stillWrong: '¿Qué falta?', somethingNew: 'Avise a la oficina de algo nuevo',
  photosSent: 'Fotos enviadas a la oficina', again: 'Se descompuso otra vez', brokeAgain: (d) => `Se descompuso otra vez. Se arregló el ${showDay(d, true, 'es')}.`, finishFirst: 'Primero termine o borre su último reporte',
  takeBack: '¿Retirar esta solicitud?', cancel: 'Cancelarla', keep: 'Dejarla', cancelled: 'Cancelada', mistake: '¿La envió por error? Cancélela',
  toHome: 'Poner StateWide en mi pantalla de inicio', toHomeTitle: 'Póngalo en su pantalla de inicio', close: 'Listo',
  iPhone: ['Toque el botón Compartir de su navegador.', 'Elija Agregar a Inicio y luego Agregar.'], android: ['Abra el menú de su navegador, casi siempre tres puntos.', 'Elija Agregar a la pantalla principal.'],
  openIcon: 'Abra el ícono nuevo antes de una hora. Si se lo pide, toque “Open on this phone”.',
};

/** The buttons on the report save English, so the office reads those in English whichever language the manager uses. */
const problemNames: Record<string, string> = {
  Leak: 'Fuga de agua', 'No heat': 'Sin calefacción', 'No power': 'Sin luz', 'Clogged drain': 'Drenaje tapado', 'Door or lock': 'Puerta o cerradura', 'Appliance broken': 'Aparato dañado',
};

export const managerLanguages: Record<Language, ManagerWords> = { en, es };
/** English everywhere, except on a manager's page in Spanish. The office's own form also shows some of these. */
export const ManagerSpeech = createContext<ManagerWords>(en);
export const useManagerWords = () => useContext(ManagerSpeech);

export const showProblem = (w: ManagerWords, title: string) => (w === es && Object.hasOwn(problemNames, title) ? problemNames[title] : title);
export const saveProblem = (w: ManagerWords, text: string) => (w === es && Object.entries(problemNames).find(([, name]) => name === text)?.[0]) || text;
export const placeName = (w: ManagerWords, data: Data, unitId: string | null) => (unitId ? `${w.apt} ${data.units.find((u) => u.id === unitId)?.label ?? '?'}` : w.whole);
