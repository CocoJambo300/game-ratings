import { describe, expect, it } from 'vitest';
import { resolveSeason, seasonOn } from './season';

describe('seasonOn', () => {
  it('covers 15 December – 14 January inclusive', () => {
    expect(seasonOn(new Date(2026, 11, 14, 23, 59))).toBeNull();
    expect(seasonOn(new Date(2026, 11, 15))).toBe('newyear');
    expect(seasonOn(new Date(2026, 11, 31))).toBe('newyear');
    expect(seasonOn(new Date(2027, 0, 1))).toBe('newyear');
    expect(seasonOn(new Date(2027, 0, 14, 23, 59))).toBe('newyear');
    expect(seasonOn(new Date(2027, 0, 15))).toBeNull();
    expect(seasonOn(new Date(2027, 6, 1))).toBeNull();
  });
});

describe('resolveSeason', () => {
  const july = new Date(2027, 6, 1);
  const december = new Date(2026, 11, 29);
  it('lets the address override the date', () => {
    expect(resolveSeason('?season=newyear', july)).toBe('newyear');
    expect(resolveSeason('?season=off', december)).toBeNull();
  });
  it('falls back to the date', () => {
    expect(resolveSeason('?as=2', december)).toBe('newyear');
    expect(resolveSeason('?season=other', july)).toBeNull();
  });
});
