// endpoints/createGame.js — adds a game, optionally with the caller's rating.
// input: { game: GameInput, myRating?: { score, comment } | null } → Game

import { rejectInvalid, requireMember } from '../lib/auth.js';
import { insertGame, loadGame, upsertRating } from '../lib/games.js';
import { parseGameInput, parseRatingInput } from '../lib/validate.js';

export default async function (input, ctx) {
  const { me } = requireMember(ctx);

  const game = parseGameInput(input.game);
  rejectInvalid(game.errors);

  let rating = null;
  if (input.myRating !== null && input.myRating !== undefined) {
    rating = parseRatingInput(input.myRating);
    rejectInvalid(rating.errors);
  }

  const id = await insertGame(game.value, me.id);
  if (rating && (rating.value.score !== null || rating.value.comment !== null)) {
    await upsertRating(id, me.id, rating.value);
  }
  return loadGame(id);
}
