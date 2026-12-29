import { describe, expect, it } from 'vitest';
import { formatAverage, plural } from './format';
import { EMPTY_FILTERS, filterGames, knownPlatforms, sortGames, sortOptions, unratedOptions, type UnratedFilter } from './list';
import { pickRandom } from './pick';
import { averageScore } from './ratings';
import { itemsOf, statusLabel } from './sections';
import { computeStats } from './stats';
import type { Game, Session } from './types';
import { computeYear, summaryYears } from './year';
import { normalizeGameInput, validateGameInput, validateRatingInput } from './validate';

const session: Session = { me: { id: 1, name: 'A' }, others: [{ id: 2, name: 'B' }] };
const trio: Session = { me: { id: 1, name: 'A' }, others: [{ id: 2, name: 'B' }, { id: 3, name: 'C' }] };

let nextId = 1;
function game(p: Partial<Game> & { scores?: (number | null)[] }): Game {
  const { scores = [null, null], ...rest } = p;
  const ratings = scores
    .map((score, i) => ({ userId: i + 1, score, comment: null, reactions: [], updatedAt: '' }))
    .filter((r) => r.score !== null);
  return {
    id: nextId++,
    kind: 'game',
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
    seasons: [],
    episodeRatings: [],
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
    expect(sortGames(games, 'member:2', session)[0].title).toBe('Ёлка');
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
    const titles = (unrated: UnratedFilter) =>
      filterGames(list, { ...EMPTY_FILTERS, unrated }, session).map((g) => g.title);
    expect(titles('any')).toEqual(['only me', 'only partner', 'nobody']);
    expect(titles('mine')).toEqual(['only partner', 'nobody']);
    expect(titles('member:2')).toEqual(['only me', 'nobody']);
    expect(titles('all')).toEqual(['nobody']);
  });

  it('offers every other member in sorting and filters', () => {
    expect(sortOptions(trio, 'По дате').map((o) => o.key)).toEqual(['finished', 'average', 'mine', 'member:2', 'member:3', 'title']);
    expect(unratedOptions(trio).map((o) => o.key)).toEqual(['any', 'mine', 'member:2', 'member:3', 'all']);
    const list = [game({ title: 'x', scores: [8, 9, null] }), game({ title: 'y', scores: [1, 2, 3] })];
    const titles = (unrated: UnratedFilter) => filterGames(list, { ...EMPTY_FILTERS, unrated }, trio).map((g) => g.title);
    expect([titles('any'), titles('member:3'), titles('member:2'), titles('all')]).toEqual([['x'], ['x'], [], []]);
    expect(sortGames(list, 'member:3', trio)[0].title).toBe('y');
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
    expect(s.averages.map((a) => [a.member.name, a.average, a.count])).toEqual([['A', 9, 2], ['B', 7, 3]]);
    expect(s.totalHours).toBe(15.5);
    expect(s.top.map((r) => r.game.title)).toEqual(['C', 'B', 'A']);
    expect(s.disagreements).toHaveLength(1);
    expect(s.disagreements[0]).toMatchObject({ sides: [{ member: { id: 1 }, score: 10 }, { member: { id: 2 }, score: 4 }], diff: 6 });
  });

  it('takes the two scores furthest apart in a bigger group', () => {
    const of = (scores: (number | null)[]) =>
      computeStats([game({ scores })], trio).disagreements.map((d) => [...d.sides.map((s) => [s.member.name, s.score]), d.diff]);
    expect(of([5, 2, 9])).toEqual([[['B', 2], ['C', 9], 7]]);
    expect(of([9, 9, 3])).toEqual([[['A', 9], ['C', 3], 6]]);
    expect(of([null, 7, 4])).toEqual([[['B', 7], ['C', 4], 3]]);
    expect(of([6, 6, 6])).toEqual([]);
    expect(of([6, null, null])).toEqual([]);
  });
});

describe('validation', () => {
  const base = normalizeGameInput({
    kind: 'game',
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

  it('needs a platform for games only', () => {
    expect(validateGameInput({ ...base, platform: '' }).platform).toBeDefined();
    expect(validateGameInput({ ...base, kind: 'movie', platform: '' })).toEqual({});
  });

  it('checks rating score range', () => {
    expect(validateRatingInput({ score: 0, comment: null }).score).toBeDefined();
    expect(validateRatingInput({ score: 7.5, comment: null }).score).toBeDefined();
    expect(validateRatingInput({ score: 10, comment: null })).toEqual({});
    expect(validateRatingInput({ score: null, comment: 'ok' })).toEqual({});
  });
});

describe('sections', () => {
  const items = [
    game({ title: 'Hades' }),
    game({ kind: 'movie', title: 'Дюна', platform: '', status: 'planned' }),
    game({ kind: 'series', title: 'Аркейн', platform: 'Дома' }),
  ];

  it('splits the list and words statuses by kind', () => {
    expect(itemsOf(items, 'games').map((g) => g.title)).toEqual(['Hades']);
    expect(itemsOf(items, 'cinema').map((g) => g.title)).toEqual(['Дюна', 'Аркейн']);
    expect(statusLabel(items[0])).toBe('Пройдено');
    expect(statusLabel(items[1])).toBe('Собираемся посмотреть');
  });

  it('filters by kind and ignores an empty place', () => {
    expect(filterGames(items, { ...EMPTY_FILTERS, kind: 'series' }, session)).toHaveLength(1);
    expect(knownPlatforms(itemsOf(items, 'cinema'), [])).toEqual(['Дома']);
    expect(computeStats([game({ kind: 'movie', platform: '' })], session).byPlatform).toEqual([]);
  });
});

describe('pickRandom', () => {
  const a = game({ title: 'a', status: 'planned' });
  const b = game({ title: 'b', status: 'planned' });
  const done = game({ title: 'done' });

  it('chooses only planned items and covers all of them', () => {
    expect(pickRandom([done, a, b], null, () => 0)?.title).toBe('a');
    expect(pickRandom([done, a, b], null, () => 0.999)?.title).toBe('b');
    expect(pickRandom([done])).toBeNull();
  });

  it('does not repeat the previous one unless it is the only option', () => {
    for (const r of [0, 0.5, 0.999]) expect(pickRandom([a, b], a.id, () => r)?.title).toBe('b');
    expect(pickRandom([a], a.id)?.title).toBe('a');
  });
});

describe('year review', () => {
  const list = [
    game({ title: 'A', finishedAt: '2026-01-31', scores: [10, 9], hours: 10 }),
    game({ title: 'B', finishedAt: '2026-03-01', scores: [3, 9], hours: 2.5 }),
    game({ title: 'C', finishedAt: '2026-03-20', scores: [8, 8] }),
    game({ title: 'D', finishedAt: '2026-05-01', status: 'dropped' }),
    game({ title: 'old', finishedAt: '2025-12-31', scores: [10, 10] }),
    game({ title: 'now', finishedAt: '2027-01-01', status: 'playing' }),
    game({ title: 'undated', scores: [10, 10] }),
  ];

  it('lists only years with something finished', () => {
    expect(summaryYears(list)).toEqual([2026, 2025]);
  });

  it('sums up one year', () => {
    const y = computeYear(list, 2026, session);
    expect(y).toMatchObject({ completed: 3, dropped: 1, hours: 12.5, sameScore: 1, allScored: 3 });
    expect(y.averages[0].average).toBe(7);
    expect(y.top.map((t) => t.game.title)).toEqual(['A', 'C', 'B']);
    expect(y.biggestDisagreement?.game.title).toBe('B');
    expect(y.busiestMonth).toEqual({ month: 2, count: 2 });
  });

  it('is empty for a year without data', () => {
    expect(computeYear(list, 2020, session)).toMatchObject({ completed: 0, top: [], busiestMonth: null, averages: [{ average: null }, { average: null }] });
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
