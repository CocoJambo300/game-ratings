import { expect, it } from 'vitest';
import { currentSeason, episodesAverage, episodeScore } from './episodes';
import type { Game } from './types';

const game = {
  seasons: [3, 2],
  episodeRatings: [
    { userId: 1, season: 1, scores: [8, null, 10] },
    { userId: 2, season: 1, scores: [6] },
    { userId: 1, season: 2, scores: [null, 3] },
  ],
} as unknown as Game;

it('finds the score of an episode', () => {
  expect(episodeScore(game, 1, 1, 3)).toBe(10);
  for (const [user, season, episode] of [[1, 1, 2], [2, 1, 3], [2, 2, 1], [3, 1, 1]])
    expect(episodeScore(game, user, season, episode)).toBeNull();
});

it('averages episodes of everyone, of one person, of one season', () => {
  expect(episodesAverage(game)).toBe(27 / 4);
  expect(episodesAverage(game, { userId: 1 })).toBe(7);
  expect(episodesAverage(game, { season: 1 })).toBe(8);
  expect(episodesAverage(game, { userId: 2, season: 2 })).toBeNull();
});

it('opens the season the person has stopped at', () => {
  expect([1, 2, 3].map((id) => currentSeason(game, id))).toEqual([2, 1, 1]);
});
