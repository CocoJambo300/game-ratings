import { yearOf } from './format';
import { computeStats, type Disagreement, type RankedGame } from './stats';
import { scoreOf } from './ratings';
import type { Game, Session } from './types';

export interface YearSummary {
  /** Finished during the year (status «Пройдено» / «Посмотрели»). */
  completed: number;
  dropped: number;
  hours: number;
  /** Best average; items scored by both win a tie. */
  top: RankedGame[];
  biggestDisagreement: Disagreement | null;
  /** Both gave exactly the same score. */
  sameScore: number;
  /** Scored by both: the base for `sameScore`. */
  bothScored: number;
  myAverage: number | null;
  partnerAverage: number | null;
  /** Month (0–11) with the most completed items; the earliest one on a tie. */
  busiestMonth: { month: number; count: number } | null;
}

const inYear = (g: Game, year: number) =>
  yearOf(g.finishedAt) === year && (g.status === 'completed' || g.status === 'dropped');

/** Years that have something to sum up, newest first. */
export function summaryYears(items: readonly Game[]): number[] {
  const years = new Set<number>();
  for (const g of items) {
    const year = yearOf(g.finishedAt);
    if (year !== null && inYear(g, year)) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

export function computeYear(items: readonly Game[], year: number, session: Session): YearSummary {
  const list = items.filter((g) => inYear(g, year));
  const stats = computeStats(list, session, 3);

  const months = new Array<number>(12).fill(0);
  let bothScored = 0;
  let sameScore = 0;
  for (const g of list) {
    if (g.status === 'completed') months[Number(g.finishedAt!.slice(5, 7)) - 1] += 1;
    const mine = scoreOf(g, session.me.id);
    const theirs = scoreOf(g, session.partner.id);
    if (mine !== null && theirs !== null) {
      bothScored += 1;
      if (mine === theirs) sameScore += 1;
    }
  }
  const max = Math.max(...months);

  return {
    completed: stats.byStatus.completed,
    dropped: stats.byStatus.dropped,
    hours: stats.totalHours,
    top: stats.top,
    biggestDisagreement: stats.disagreements[0] ?? null,
    sameScore,
    bothScored,
    myAverage: stats.myAverage,
    partnerAverage: stats.partnerAverage,
    busiestMonth: max > 0 ? { month: months.indexOf(max), count: max } : null,
  };
}
