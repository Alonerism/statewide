import type { RepairType } from '@/data/types';
import { currentLanguage, t } from './language';

/**
 * What a manager can pick, under the same kinds the office counts by, with the Spanish next to it.
 * A report is saved in English, and its kind is read from those words. A test checks that each one lands in its group.
 */
export const PROBLEMS: { type: RepairType; es: string; list: [en: string, es: string][] }[] = [
  { type: 'water', es: 'Agua y drenajes', list: [
    ['Leak', 'Fuga de agua'], ['Clogged drain', 'Drenaje tapado'], ['Clogged toilet', 'Inodoro tapado'], ['Faucet or shower', 'Llave o regadera'], ['No hot water', 'Sin agua caliente'], ['No water', 'Sin agua'],
  ] },
  { type: 'heat', es: 'Calefacción y gas', list: [
    ['No heat', 'Sin calefacción'], ['Air conditioning', 'Aire acondicionado'], ['Smoke alarm', 'Alarma de humo'],
  ] },
  { type: 'power', es: 'Luces y electricidad', list: [
    ['No power', 'Sin luz'], ['Light not working', 'Lámpara que no prende'], ['Outlet or switch', 'Enchufe o interruptor'], ['Fan', 'Ventilador'],
  ] },
  { type: 'appliance', es: 'Aparatos', list: [
    ['Refrigerator', 'Refrigerador'], ['Stove or oven', 'Estufa u horno'], ['Dishwasher', 'Lavaplatos'], ['Washer or dryer', 'Lavadora o secadora'],
  ] },
  { type: 'door', es: 'Puertas y ventanas', list: [
    ['Door or lock', 'Puerta o cerradura'], ['Window or screen', 'Ventana o mosquitero'], ['Blinds', 'Persianas'], ['Garage or gate', 'Cochera o portón'],
  ] },
  { type: 'shell', es: 'Techo, paredes y pintura', list: [
    ['Roof', 'Techo de afuera'], ['Wall or ceiling', 'Pared o techo de adentro'], ['Floor or tile', 'Piso o azulejo'], ['Paint', 'Pintura'],
  ] },
  { type: 'other', es: 'Lo demás', list: [
    ['Bugs or mice', 'Insectos o ratones'], ['Mold', 'Moho'], ['Elevator', 'Elevador'], ['Trash or cleaning', 'Basura o limpieza'],
  ] },
];

/** The last one was a button until December 2026, so older reports still have it. */
const spanish = new Map([...PROBLEMS.flatMap((g) => g.list), ['Appliance broken', 'Aparato descompuesto']] as [string, string][]);
export const problemInSpanish = (title: string) => spanish.get(title) ?? title;
export const isListed = (title: string) => PROBLEMS.some((g) => g.list.some(([en]) => en === title));
/** A repair's name as it is read on screen. It is always kept in English when it came from the list. */
export const titleShown = (title: string) => (currentLanguage() === 'es' ? problemInSpanish(title) : title);
/** StateWide starts some notes itself, always in English. The rest of a note stays as it was typed. */
export const noteShown = (text: string) => {
  const m = /^(Not finished yet|Still open): ([^]*)$/.exec(text);
  return !m ? text : m[1] === 'Still open' ? t('Still open: {why}', { why: m[2] }) : t('Not finished yet: {why}', { why: m[2] });
};
