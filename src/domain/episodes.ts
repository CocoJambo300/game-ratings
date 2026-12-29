import type { Game, UserId } from './types';

/** Seasons and episodes are counted from 1. */
export function episodeScore(game: Game, userId: UserId, season: number, episode: number): number | null {
  return game.episodeRatings.find((r) => r.userId === userId && r.season === season)?.scores[episode - 1] ?? null;
}

/** Mean score of the episodes, optionally of one person and/or one season; null when there are none. */
export function episodesAverage(game: Game, only: { userId?: UserId; season?: number } = {}): number | null {
  const scores = game.episodeRatings
    .filter((r) => (only.userId ?? r.userId) === r.userId && (only.season ?? r.season) === r.season)
    .flatMap((r) => r.scores)
    .filter((s): s is number => s !== null);
  return scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
}

/** The season to show first: the last one this person has scored something in. */
export function currentSeason(game: Game, userId: UserId): number {
  const scored = game.episodeRatings
    .filter((r) => r.userId === userId && r.season <= game.seasons.length && r.scores.some((s) => s !== null))
    .map((r) => r.season);
  return Math.max(1, ...scored);
}
