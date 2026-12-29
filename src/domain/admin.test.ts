import { expect, it } from 'vitest';
import { summarize, type GroupStats } from './admin';

it('summarize counts complete couples apart from those waiting for a partner', () => {
  const g = (over: Partial<GroupStats>): GroupStats => ({
    id: 1, createdAt: '2026-12-29T00:00:00Z', home: false, members: ['A', 'B'], games: 0, cinema: 0, covers: 0, stars: 0, lastActivity: null, ...over,
  });
  expect(summarize([g({ games: 16, cinema: 3, covers: 5 }), g({ members: ['C'] }), g({ games: 1 })])).toEqual({
    couples: 2, waiting: 1, records: 20, covers: 5,
  });
});
