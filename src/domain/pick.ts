import type { Game } from './types';

/**
 * A random planned item for «Во что поиграть?» / «Что посмотреть?».
 * `previousId` is skipped while there is anything else to offer.
 */
export function pickRandom(
  items: readonly Game[],
  previousId: number | null = null,
  random: () => number = Math.random,
): Game | null {
  const planned = items.filter((g) => g.status === 'planned');
  const fresh = planned.filter((g) => g.id !== previousId);
  const pool = fresh.length > 0 ? fresh : planned;
  return pool.length > 0 ? pool[Math.floor(random() * pool.length)] : null;
}
