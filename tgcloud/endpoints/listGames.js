// endpoints/listGames.js — all games with both members' ratings.
// → Game[]

import { requireMember } from '../lib/auth.js';
import { listGames } from '../lib/games.js';

export default async function (_input, ctx) {
  requireMember(ctx);
  return listGames();
}
