import { expect, it } from 'vitest';
import { summarize, type GroupStats } from './admin';

it('summarize counts groups apart from those still waiting for a second person', () => {
  const g = (over: Partial<GroupStats>): GroupStats => ({
    id: 1, name: 'Группа 1', createdAt: '2026-12-29T00:00:00Z', home: false, members: ['A', 'B'], games: 0, cinema: 0, covers: 0, stars: 0, lastActivity: null, ...over,
  });
  expect(summarize([g({ games: 16, cinema: 3, covers: 5 }), g({ members: ['C'] }), g({ games: 1, members: ['A', 'B', 'C', 'D', 'E'] })])).toEqual({
    groups: 2, waiting: 1, records: 20, covers: 5,
  });
});
