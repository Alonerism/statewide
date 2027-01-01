import { claude } from './claude';
import { dispatch } from './dispatch';
import { insurance } from './insurance';
import { office } from './office';
import { places } from './places';
import { repairs } from './repairs';
import { review } from './review';
import { sending } from './sending';
import { server } from './server';
import { shared } from './shared';

/** English text to Spanish. One file for each part of StateWide, so that people working on different parts don't collide. */
export const es: Record<string, string> = { ...claude, ...dispatch, ...insurance, ...office, ...places, ...repairs, ...review, ...sending, ...server, ...shared };

export { server };
