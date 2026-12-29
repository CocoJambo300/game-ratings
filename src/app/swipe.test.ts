import { describe, expect, it } from 'vitest';
import { dragOffset, swipeAxis, swipeTarget } from './swipe';
import { routeOf, tabOf, tabOrder } from './tabs';

describe('swipe', () => {
  it('tells a swipe from scrolling', () => {
    expect(swipeAxis(6, 6)).toBeNull();
    expect(swipeAxis(-20, 5)).toBe('x');
    expect(swipeAxis(20, 18)).toBe('y');
    expect(swipeAxis(2, -40)).toBe('y');
  });

  it('follows the finger and resists at the ends', () => {
    expect(dragOffset(-80, 0, 4)).toBe(-80);
    expect(dragOffset(80, 0, 4)).toBe(20);
    expect(dragOffset(-80, 3, 4)).toBe(-20);
  });

  it('switches by one after a long or a fast move only', () => {
    const to = (dx: number, speed: number, index = 1) => swipeTarget(dx, speed, 400, index, 4);
    expect(to(-150, 0)).toBe(2);
    expect(to(150, 0)).toBe(0);
    expect(to(-60, 0)).toBe(1);
    expect(to(-60, -0.8)).toBe(2);
    expect(to(-15, -2)).toBe(1);
    expect(to(-200, 0.8)).toBe(1); // pulled back
    expect(to(300, 1, 0)).toBe(0);
    expect(to(-300, -1, 3)).toBe(3);
  });
});

it('tabs go in the order of the header and only over root screens', () => {
  expect(tabOrder(['cinema'])).toEqual(['cinema', 'stats', 'settings']);
  expect(tabOf({ name: 'game', id: 1 })).toBeNull();
  expect(tabOf({ name: 'list', section: 'cinema' })).toBe('cinema');
  expect(routeOf('stats', { name: 'list', section: 'cinema' }, ['games', 'cinema'])).toEqual({ name: 'stats', section: 'cinema' });
  expect(routeOf('stats', { name: 'settings' }, ['games', 'cinema'])).toEqual({ name: 'stats', section: 'games' });
});
