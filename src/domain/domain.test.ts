import { describe, expect, it } from 'vitest';
import { formatAverage, plural } from './format';
import { EMPTY_FILTERS, filterGames, knownPlatforms, sortGames } from './list';
import { averageScore } from './ratings';
import { computeStats } from './stats';
import type { Game, Session } from './types';
import { normalizeGameInput, validateGameInput, validateRatingInput } from './validate';

const session: Session = { me: { id: 1, name: 'A' }, partner: { id: 2, name: 'B' } };

let nextId = 1;
function game(p: Partial<Game> & { scores?: [number | null, number | null] }): Game {
  const { scores = [null, null], ...rest } = p;
  const ratings = (
    [
      [1, scores[0]],
      [2, scores[1]],
    ] as const
  )
    .filter(([, s]) => s !== null)
    .map(([userId, score]) => ({ userId, score, comment: null, updatedAt: '' }));
  return {
    id: nextId++,
    title: 'Game',
    platform: 'PC',
    finishedAt: null,
    status: 'completed',
    hours: null,
    coverUrl: null,
    coverFileId: null,
    coverThumbFileId: null,
    createdBy: 1,
    createdAt: '',
    updatedAt: '',
    ratings,
    ...rest,
  };
}

describe('ratings', () => {
  it('averages only present scores', () => {
    expect(averageScore(game({ scores: [8, 7] }))).toBe(7.5);
    expect(averageScore(game({ scores: [9, null] }))).toBe(9);
    expect(averageScore(game({}))).toBeNull();
  });

  it('formats average with one decimal and a comma', () => {
    expect(formatAverage(7.5)).toBe('7,5');
    expect(formatAverage(8)).toBe('8,0');
    expect(formatAverage(20 / 3)).toBe('6,7');
    expect(formatAverage(null)).toBe('—');
  });
});

describe('list', () => {
  const games = [
    game({ title: 'Celeste', finishedAt: '2024-05-01', scores: [9, 7], platform: 'Switch' }),
    game({ title: 'Ёлка', finishedAt: null, scores: [null, 10], status: 'dropped' }),
    game({ title: 'Alan Wake 2', finishedAt: '2025-01-10', scores: [6, 6] }),
  ];

  it('sorts by finish date, newest first, undated last', () => {
    expect(sortGames(games, 'finished', session).map((g) => g.title)).toEqual([
      'Alan Wake 2',
      'Celeste',
      'Ёлка',
    ]);
  });

  it('sorts by my score with unrated last', () => {
    expect(sortGames(games, 'mine', session).map((g) => g.title)).toEqual([
      'Celeste',
      'Alan Wake 2',
      'Ёлка',
    ]);
  });

  it('sorts by partner score and by average', () => {
    expect(sortGames(games, 'partner', session)[0].title).toBe('Ёлка');
    expect(sortGames(games, 'average', session)[0].title).toBe('Ёлка');
  });

  it('sorts titles alphabetically (Russian collation: Cyrillic before Latin)', () => {
    expect(sortGames(games, 'title', session).map((g) => g.title)).toEqual([
      'Ёлка',
      'Alan Wake 2',
      'Celeste',
    ]);
  });

  it('filters by query (case and ё insensitive), platform and status', () => {
    expect(filterGames(games, { ...EMPTY_FILTERS, query: 'елк' }, session)).toHaveLength(1);
    expect(filterGames(games, { ...EMPTY_FILTERS, platform: 'Switch' }, session)).toHaveLength(1);
    expect(filterGames(games, { ...EMPTY_FILTERS, status: 'dropped' }, session)).toHaveLength(1);
  });

  it('filters games that still need a score', () => {
    const list = [
      game({ title: 'both rated', scores: [8, 9] }),
      game({ title: 'only me', scores: [8, null] }),
      game({ title: 'only partner', scores: [null, 9] }),
      game({ title: 'nobody', scores: [null, null] }),
      game({ title: 'not played yet', status: 'planned' }),
    ];
    const titles = (unrated: 'any' | 'mine' | 'partner' | 'both') =>
      filterGames(list, { ...EMPTY_FILTERS, unrated }, session).map((g) => g.title);
    expect(titles('any')).toEqual(['only me', 'only partner', 'nobody']);
    expect(titles('mine')).toEqual(['only partner', 'nobody']);
    expect(titles('partner')).toEqual(['only me', 'nobody']);
    expect(titles('both')).toEqual(['nobody']);
  });

  it('merges default and used platforms', () => {
    expect(knownPlatforms([game({ platform: 'Dreamcast' })], ['PC'])).toEqual(['PC', 'Dreamcast']);
  });
});

describe('stats', () => {
  it('computes counts, averages, top and disagreements', () => {
    const games = [
      game({ title: 'A', finishedAt: '2024-01-01', scores: [10, 4], platform: 'PC', hours: 10 }),
      game({ title: 'B', finishedAt: '2025-01-01', scores: [8, 8], platform: 'PS5', hours: 5.5 }),
      game({ title: 'C', finishedAt: '2025-06-01', scores: [null, 9], platform: 'PC' }),
      game({ title: 'D', finishedAt: null, status: 'dropped' }),
      game({ title: 'E', status: 'planned', platform: 'Switch' }),
    ];
    const s = computeStats(games, session);
    expect(s.total).toBe(4);
    expect(s.byYear).toEqual([
      { year: 2025, count: 2 },
      { year: 2024, count: 1 },
      { year: null, count: 1 },
    ]);
    expect(s.byPlatform[0]).toEqual({ platform: 'PC', count: 3 });
    expect(s.byPlatform.some((p) => p.platform === 'Switch')).toBe(false);
    expect(s.byStatus.dropped).toBe(1);
    expect(s.byStatus.planned).toBe(1);
    expect(s.myAverage).toBe(9);
    expect(s.partnerAverage).toBe(7);
    expect(s.totalHours).toBe(15.5);
    expect(s.top.map((r) => r.game.title)).toEqual(['C', 'B', 'A']);
    expect(s.disagreements).toHaveLength(1);
    expect(s.disagreements[0]).toMatchObject({ mine: 10, partner: 4, diff: 6 });
  });
});

describe('validation', () => {
  const base = normalizeGameInput({
    title: '  Hades  ',
    platform: 'PC',
    finishedAt: '',
    status: 'completed',
    hours: null,
    coverUrl: ' ',
    coverFileId: null,
    coverThumbFileId: null,
  });

  it('normalizes empty optional fields', () => {
    expect(base.title).toBe('Hades');
    expect(base.finishedAt).toBeNull();
    expect(base.coverUrl).toBeNull();
    expect(validateGameInput(base)).toEqual({});
  });

  it('rejects bad values', () => {
    const e = validateGameInput({
      ...base,
      title: '',
      finishedAt: '2025-02-30',
      hours: -1,
      coverUrl: 'javascript:alert(1)',
    });
    expect(Object.keys(e).sort()).toEqual(['coverUrl', 'finishedAt', 'hours', 'title']);
  });

  it('checks rating score range', () => {
    expect(validateRatingInput({ score: 0, comment: null }).score).toBeDefined();
    expect(validateRatingInput({ score: 7.5, comment: null }).score).toBeDefined();
    expect(validateRatingInput({ score: 10, comment: null })).toEqual({});
    expect(validateRatingInput({ score: null, comment: 'ok' })).toEqual({});
  });
});

describe('plural', () => {
  it('picks Russian forms', () => {
    const f: [string, string, string] = ['игра', 'игры', 'игр'];
    expect([1, 2, 5, 11, 21, 22, 25].map((n) => plural(n, f))).toEqual([
      'игра',
      'игры',
      'игр',
      'игр',
      'игра',
      'игры',
      'игр',
    ]);
  });
});
