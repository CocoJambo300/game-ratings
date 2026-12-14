// endpoints/deleteGame.js — deletes a game together with its ratings.
// input: { id: number } → { deleted: true }

import { EndpointError } from 'sdk';
import { requireMember } from '../lib/auth.js';
import { deleteGameCascade } from '../lib/games.js';
import { parseId } from '../lib/validate.js';

export default async function (input, ctx) {
  requireMember(ctx);

  const id = parseId(input.id);
  if (id === null) throw new EndpointError('Неверный id игры', { code: 'VALIDATION' });

  await deleteGameCascade(id);
  return { deleted: true };
}
