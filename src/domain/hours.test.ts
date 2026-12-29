import { describe, expect, it } from 'vitest';
import { hoursToField, parseHours } from './format';

describe('hours field', () => {
  it('reads commas and dots, rounds to one decimal place', () => {
    expect(parseHours('118,5')).toBe(118.5);
    expect(parseHours(' 40 ')).toBe(40);
    expect(parseHours('5.25')).toBe(5.3);
  });
  it('tells an empty field from a wrong one', () => {
    expect(parseHours('  ')).toBeNull();
    expect(parseHours('много')).toBeNaN();
  });
  it('shows a saved value so that it reads back unchanged', () => {
    expect(hoursToField(null)).toBe('');
    for (const h of [0, 2.8, 118.5]) expect(parseHours(hoursToField(h))).toBe(h);
  });
});
