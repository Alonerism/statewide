import { claude } from './claude';
import { dispatch } from './dispatch';
import { office } from './office';
import { places } from './places';
import { repairs } from './repairs';
import { review } from './review';
import { server } from './server';
import { shared } from './shared';

/** English text to Spanish. One file for each part of StateWide, so that people working on different parts don't collide. */
export const es: Record<string, string> = { ...claude, ...dispatch, ...office, ...places, ...repairs, ...review, ...server, ...shared };

export { server };
