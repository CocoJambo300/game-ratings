import { yearOf } from './format';
import { averageScore, scoreOf } from './ratings';
import type { Game, GameStatus, Session } from './types';

export interface YearCount {
  /** null = games without a finish date. */
  year: number | null;
  count: number;
}

export interface PlatformCount {
  platform: string;
  count: number;
}

export interface RankedGame {
  game: Game;
  average: number;
}

export interface Disagreement {
  game: Game;
  mine: number;
  partner: number;
  diff: number;
}

export interface Stats {
  /** Played games: everything except «Собираемся пройти», which only counts in byStatus. */
  total: number;
  byYear: YearCount[];
  byStatus: Record<GameStatus, number>;
  byPlatform: PlatformCount[];
  myAverage: number | null;
  partnerAverage: number | null;
  myRatedCount: number;
  partnerRatedCount: number;
  totalHours: number;
  top: RankedGame[];
  disagreements: Disagreement[];
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export function computeStats(games: readonly Game[], session: Session, topSize = 10): Stats {
  const me = session.me.id;
  const partner = session.partner.id;

  const years = new Map<number | null, number>();
  const platforms = new Map<string, number>();
  const byStatus: Record<GameStatus, number> = { completed: 0, playing: 0, planned: 0, dropped: 0 };
  const myScores: number[] = [];
  const partnerScores: number[] = [];
  const ranked: RankedGame[] = [];
  const disagreements: Disagreement[] = [];
  let totalHours = 0;

  for (const game of games) {
    byStatus[game.status] += 1;
    if (game.status === 'planned') continue;

    const year = yearOf(game.finishedAt);
    years.set(year, (years.get(year) ?? 0) + 1);
    if (game.platform) platforms.set(game.platform, (platforms.get(game.platform) ?? 0) + 1);
    totalHours += game.hours ?? 0;

    const mine = scoreOf(game, me);
    const theirs = scoreOf(game, partner);
    if (mine !== null) myScores.push(mine);
    if (theirs !== null) partnerScores.push(theirs);

    const average = averageScore(game);
    if (average !== null) ranked.push({ game, average });

    if (mine !== null && theirs !== null && mine !== theirs) {
      disagreements.push({ game, mine, partner: theirs, diff: Math.abs(mine - theirs) });
    }
  }

  const byYear = [...years.entries()]
    .map(([year, count]) => ({ year, count }))
    // Newest year first, undated at the end.
    .sort((a, b) => (a.year === null ? 1 : b.year === null ? -1 : b.year - a.year));

  const byPlatform = [...platforms.entries()]
    .map(([platform, count]) => ({ platform, count }))
    .sort((a, b) => b.count - a.count || a.platform.localeCompare(b.platform, 'ru'));

  // Games scored by both come first among equal averages: they are a more reliable "top".
  const ratedCount = (g: Game) => g.ratings.filter((r) => r.score !== null).length;
  ranked.sort((a, b) => b.average - a.average || ratedCount(b.game) - ratedCount(a.game));
  disagreements.sort((a, b) => b.diff - a.diff);

  return {
    total: games.length - byStatus.planned,
    byYear,
    byStatus,
    byPlatform,
    myAverage: mean(myScores),
    partnerAverage: mean(partnerScores),
    myRatedCount: myScores.length,
    partnerRatedCount: partnerScores.length,
    totalHours,
    top: ranked.slice(0, topSize),
    disagreements: disagreements.slice(0, topSize),
  };
}
