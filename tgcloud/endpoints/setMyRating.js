// endpoints/setMyRating.js — sets the CALLER's own score and comment.
// The user id always comes from verified init data, so nobody can edit the
// partner's rating. input: { gameId: number, rating: { score, comment } } → Game

import { EndpointError } from 'sdk';
import { rejectInvalid, requireMember } from '../lib/auth.js';
import { assertGameExists, loadGame, upsertRating } from '../lib/games.js';
import { parseId, parseRatingInput } from '../lib/validate.js';

export default async function (input, ctx) {
  const { me } = requireMember(ctx);

  const gameId = parseId(input.gameId);
  if (gameId === null) throw new EndpointError('Неверный id игры', { code: 'VALIDATION' });

  const rating = parseRatingInput(input.rating);
  rejectInvalid(rating.errors);

  await assertGameExists(gameId);
  await upsertRating(gameId, me.id, rating.value);
  return loadGame(gameId);
}
