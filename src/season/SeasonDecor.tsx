import { season } from '../telegram/webapp';
import { Garland } from './Garland';
import { Snow } from './Snow';

/** Decorations of the current season; nothing for the rest of the year. */
export function SeasonDecor() {
  if (season !== 'newyear') return null;
  return (
    <>
      <Garland />
      <Snow />
    </>
  );
}
