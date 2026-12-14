// Unit tests for the SDK-free server modules in tgcloud/lib/.
import { describe, expect, it } from 'vitest';
import { gamesDto, toIso } from '../../tgcloud/lib/dto.js';
import { isConfigured, sessionFor } from '../../tgcloud/lib/members.js';
import { parseGameInput, parseId, parseRatingInput } from '../../tgcloud/lib/validate.js';

const members = [
  { id: 111, name: 'A' },
  { id: 222, name: 'B' },
];

describe('members', () => {
  it('detects an unfilled config', () => {
    expect(isConfigured([{ id: 0, name: 'A' }, { id: 0, name: 'B' }])).toBe(false);
    expect(isConfigured([{ id: 1, name: 'A' }, { id: 1, name: 'B' }])).toBe(false);
    expect(isConfigured([{ id: 1, name: 'A' }])).toBe(false);
    expect(isConfigured(members)).toBe(true);
  });

  it('allows only the two members and resolves the partner', () => {
    expect(sessionFor(members, 222)).toEqual({ me: members[1], partner: members[0] });
    expect(sessionFor(members, 333)).toBeNull();
    expect(sessionFor(members, undefined)).toBeNull();
  });
});

describe('parseGameInput', () => {
  const valid = {
    title: '  Celeste ',
    platform: 'Switch',
    finishedAt: '2024-05-01',
    status: 'playing',
    hours: 20.25,
    coverUrl: '',
    coverFileId: null,
    coverThumbFileId: 'orphan-thumb',
  };

  it('normalizes a valid game', () => {
    const { value, errors } = parseGameInput(valid);
    expect(errors).toEqual({});
    expect(value).toEqual({
      title: 'Celeste',
      platform: 'Switch',
      finishedAt: '2024-05-01',
      status: 'playing',
      hours: 20.3,
      coverUrl: null,
      coverFileId: null,
      coverThumbFileId: null, // no thumb without a main file
    });
  });

  it('rejects garbage from an untrusted client', () => {
    const { errors } = parseGameInput({
      title: 123,
      platform: 'x'.repeat(41),
      finishedAt: '2024-13-01',
      status: 'won',
      hours: '5',
      coverUrl: 'javascript:alert(1)',
    });
    expect(Object.keys(errors).sort()).toEqual(['coverUrl', 'finishedAt', 'hours', 'platform', 'status', 'title']);
    expect(parseGameInput(undefined).errors.title).toBeDefined();
  });

  it('refuses both a link and an uploaded cover', () => {
    const { errors } = parseGameInput({ ...valid, coverUrl: 'https://x/y.jpg', coverFileId: 'abc' });
    expect(errors.coverUrl).toBeDefined();
  });
});

describe('parseRatingInput', () => {
  it('accepts 1–10 integers or null', () => {
    expect(parseRatingInput({ score: 10, comment: ' ok ' })).toEqual({ value: { score: 10, comment: 'ok' }, errors: {} });
    expect(parseRatingInput({ score: null, comment: '' }).value).toEqual({ score: null, comment: null });
  });

  it('rejects out-of-range and fractional scores', () => {
    for (const score of [0, 11, 7.5, '8']) {
      expect(parseRatingInput({ score }).errors.score).toBeDefined();
    }
  });
});

describe('parseId', () => {
  it('accepts positive integers only', () => {
    expect(parseId(5)).toBe(5);
    expect([0, -1, 1.5, '5', null].map(parseId)).toEqual([null, null, null, null, null]);
  });
});

describe('dto', () => {
  it('joins ratings to games and serializes dates', () => {
    const created = new Date('2025-01-02T03:04:05.000Z');
    const games = [
      { id: 1, title: 'A', platform: 'PC', finishedAt: null, status: 'completed', hours: null, createdBy: 111, createdAt: created, updatedAt: created },
      { id: 2, title: 'B', platform: 'PC', finishedAt: null, status: 'dropped', hours: 3, createdBy: 222, createdAt: created, updatedAt: created },
    ];
    const ratings = [
      { id: 1, gameId: 2, userId: 111, score: 7, comment: null, updatedAt: created },
      { id: 2, gameId: 9, userId: 111, score: 1, comment: null, updatedAt: created }, // orphan: ignored
    ];
    const dto = gamesDto(games, ratings);
    expect(dto[0].ratings).toEqual([]);
    expect(dto[1].ratings).toEqual([{ userId: 111, score: 7, comment: null, updatedAt: '2025-01-02T03:04:05.000Z' }]);
    expect(dto[1].coverUrl).toBeNull();
    expect(dto[0].createdAt).toBe('2025-01-02T03:04:05.000Z');
    expect(toIso(created.getTime())).toBe('2025-01-02T03:04:05.000Z');
  });
});
