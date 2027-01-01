import { say } from './language';

/** What each thing that a policy can cover means, in plain words. The names are those of COVER_NAMES. */
export const COVER_MEANING: Record<string, string> = {
  Building: say('Repairs or rebuilding after a fire or other damage.'),
  Contents: say('Things we own inside, such as laundry machines and furniture. Not what tenants own.'),
  'Lost rent': say('Rent we lose while apartments can’t be lived in.'),
  'Building code upgrades': say('The extra cost when a repair has to meet today’s building rules.'),
  'Equipment breakdown': say('Boilers, elevators and electrical systems that break down.'),
  'Water and sewer backup': say('Damage when a drain or sewer backs up into the building.'),
  'Each accident': say('The most it pays when someone is hurt or sues over one accident.'),
  'All accidents in a year': say('The most it pays for all accidents in one policy year together.'),
  'Damage to rented rooms': say('Damage to rooms that we rent from someone else.'),
  'Medical costs': say('Doctor bills of someone hurt here, no matter whose fault it is.'),
  'Slander and advertising': say('Claims over something that was said, printed or advertised.'),
  'Finished work': say('Claims over work after it is finished.'),
  'Rented and borrowed cars': say('Accidents in cars we rent, borrow, or that workers own.'),
  'Theft by employees': say('Money or things taken by someone who works for us.'),
  Earthquake: say('Damage from an earthquake.'),
  Flood: say('Water that rises from outside, such as from heavy rain or a river.'),
  'Wind and hail': say('Damage from storms.'),
  Mold: say('Removing mold, and claims about it.'),
  Assault: say('Claims after an attack on the property.'),
  'Habitability claims': say('Claims that an apartment is not fit to live in.'),
};
