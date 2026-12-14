import type { Game, Rating, UserId } from './types';

export function ratingOf(game: Game, userId: UserId): Rating | null {
  return game.ratings.find((r) => r.userId === userId) ?? null;
}

export function scoreOf(game: Game, userId: UserId): number | null {
  return ratingOf(game, userId)?.score ?? null;
}

/** Mean of the scores that exist; null when nobody has scored the game yet. */
export function averageScore(game: Game): number | null {
  const scores = game.ratings.map((r) => r.score).filter((s): s is number => s !== null);
  if (scores.length === 0) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

/** Both members have scored the game. */
export function isFullyRated(game: Game, a: UserId, b: UserId): boolean {
  return scoreOf(game, a) !== null && scoreOf(game, b) !== null;
}
