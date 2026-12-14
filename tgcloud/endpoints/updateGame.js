// endpoints/updateGame.js — edits a game's fields (either member may edit).
// input: { id: number, game: GameInput } → Game

import { EndpointError } from 'sdk';
import { rejectInvalid, requireMember } from '../lib/auth.js';
import { loadGame, updateGame } from '../lib/games.js';
import { parseGameInput, parseId } from '../lib/validate.js';

export default async function (input, ctx) {
  requireMember(ctx);

  const id = parseId(input.id);
  if (id === null) throw new EndpointError('Неверный id игры', { code: 'VALIDATION' });

  const game = parseGameInput(input.game);
  rejectInvalid(game.errors);

  await updateGame(id, game.value);
  return loadGame(id);
}
