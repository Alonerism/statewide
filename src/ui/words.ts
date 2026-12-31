import { createContext, useContext } from 'react';

/** Everything a worker reads on the page of one job. The office's own words, such as the title, stay as they were typed. */
const en = {
  switchTo: 'Español', job: 'Job', urgent: 'Urgent', whole: 'Whole building', apt: 'Apt',
  closed: 'This job is closed', closedMore: 'There is nothing left to do here.',
  thanks: 'Sent. Thank you!', thanksMore: 'The office has your report. You can close this page.', change: 'Change something',
  visit: 'Visit', stillWrong: 'Still wrong', report: 'Your report', firstPhoto: 'Take the photo before when you get there. It stays on this phone until you send the report.',
  photoBefore: 'Photo before', photoAfter: 'Photo after', more: 'Add more', adding: 'Adding photos…', before: 'Before', after: 'After',
  done: 'What was done?', material: 'Material ($)', materialHint: 'No receipts needed. 0 if you bought nothing.', hours: 'Hours', by: 'Done by',
  send: 'Send to the office', sending: 'Sending…', optional: '(optional)', fill: 'Please fill this in.', number: 'Only a number, such as 1.5 or 1,250',
  noAfter: 'There is no photo after the work. Add one, or press Send again.', noRoom: 'There is no room to keep these photos. Send this before you close the page.',
  failed: 'Not sent. What you wrote is still here. Go where the signal is better and try again.',
  cantFinish: 'I can’t finish today', why: 'What is missing?', whyHint: 'A part, more time, or nobody home.', tell: 'Tell the office', cancel: 'Cancel',
  told: 'The office knows you could not finish', toldMore: 'Send the report here when it is fixed.',
};
export type Words = typeof en;

const es: Words = {
  switchTo: 'English', job: 'Trabajo', urgent: 'Urgente', whole: 'Todo el edificio', apt: 'Apto.',
  closed: 'Este trabajo está cerrado', closedMore: 'Ya no hay nada que hacer aquí.',
  thanks: '¡Enviado, gracias!', thanksMore: 'La oficina ya tiene su reporte. Puede cerrar esta página.', change: 'Cambiar algo',
  visit: 'Visita', stillWrong: 'Todavía falta', report: 'Su reporte', firstPhoto: 'Tome la foto de antes al llegar. Se queda en este teléfono hasta que envíe el reporte.',
  photoBefore: 'Foto antes', photoAfter: 'Foto después', more: 'Agregar más', adding: 'Agregando fotos…', before: 'Antes', after: 'Después',
  done: '¿Qué se hizo?', material: 'Material ($)', materialHint: 'No se necesitan recibos. 0 si no compró nada.', hours: 'Horas', by: 'Hecho por',
  send: 'Enviar a la oficina', sending: 'Enviando…', optional: '(opcional)', fill: 'Llene este campo.', number: 'Solo un número, como 1.5 o 1,250',
  noAfter: 'Falta la foto de después. Agregue una, o presione Enviar otra vez.', noRoom: 'No hay espacio para guardar estas fotos. Envíe el reporte antes de cerrar la página.',
  failed: 'No se envió. Lo que escribió sigue aquí. Busque mejor señal e intente otra vez.',
  cantFinish: 'No puedo terminar hoy', why: '¿Qué falta?', whyHint: 'Una pieza, más tiempo, o no había nadie.', tell: 'Avisar a la oficina', cancel: 'Cancelar',
  told: 'La oficina ya sabe que no pudo terminar', toldMore: 'Envíe el reporte aquí cuando esté arreglado.',
};

export type Language = 'en' | 'es';
export const languages: Record<Language, Words> = { en, es };
/** English everywhere, except where a page says otherwise. */
export const Speech = createContext<Words>(en);
export const useWords = () => useContext(Speech);
