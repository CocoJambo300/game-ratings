import { yearOf } from './format';
import { averageScore, scoreOf } from './ratings';
import type { Game, GameStatus, Member, Session } from './types';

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

export interface MemberScore {
  member: Member;
  score: number;
}

/** The two scores of a game that are furthest apart. */
export interface Disagreement {
  game: Game;
  /** My score goes first when it is one of the two. */
  sides: [MemberScore, MemberScore];
  diff: number;
}

export interface MemberAverage {
  member: Member;
  average: number | null;
  /** How many games they have scored. */
  count: number;
}

export interface Stats {
  /** Played games: everything except «Собираемся пройти», which only counts in byStatus. */
  total: number;
  byYear: YearCount[];
  byStatus: Record<GameStatus, number>;
  byPlatform: PlatformCount[];
  /** Me first, then the others. */
  averages: MemberAverage[];
  totalHours: number;
  top: RankedGame[];
  disagreements: Disagreement[];
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function disagreementOf(game: Game, members: readonly Member[]): Disagreement | null {
  const scored = members.flatMap((member) => {
    const score = scoreOf(game, member.id);
    return score === null ? [] : [{ member, score }];
  });
  if (scored.length < 2) return null;
  // Strict comparison: among equal scores the first member wins, and that is me.
  const low = scored.reduce((a, b) => (b.score < a.score ? b : a));
  const high = scored.reduce((a, b) => (b.score > a.score ? b : a));
  if (low.score === high.score) return null;
  const lowFirst = members.indexOf(low.member) < members.indexOf(high.member);
  return { game, sides: lowFirst ? [low, high] : [high, low], diff: high.score - low.score };
}

export function computeStats(games: readonly Game[], session: Session, topSize = 10): Stats {
  const members = [session.me, ...session.others];

  const years = new Map<number | null, number>();
  const platforms = new Map<string, number>();
  const byStatus: Record<GameStatus, number> = { completed: 0, playing: 0, planned: 0, dropped: 0 };
  const scores = members.map((): number[] => []);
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

    members.forEach((m, i) => {
      const score = scoreOf(game, m.id);
      if (score !== null) scores[i].push(score);
    });

    const average = averageScore(game);
    if (average !== null) ranked.push({ game, average });

    const disagreement = disagreementOf(game, members);
    if (disagreement) disagreements.push(disagreement);
  }

  const byYear = [...years.entries()]
    .map(([year, count]) => ({ year, count }))
    // Newest year first, undated at the end.
    .sort((a, b) => (a.year === null ? 1 : b.year === null ? -1 : b.year - a.year));

  const byPlatform = [...platforms.entries()]
    .map(([platform, count]) => ({ platform, count }))
    .sort((a, b) => b.count - a.count || a.platform.localeCompare(b.platform, 'ru'));

  // Games scored by more people come first among equal averages: they are a more reliable "top".
  const ratedCount = (g: Game) => g.ratings.filter((r) => r.score !== null).length;
  ranked.sort((a, b) => b.average - a.average || ratedCount(b.game) - ratedCount(a.game));
  disagreements.sort((a, b) => b.diff - a.diff);

  return {
    total: games.length - byStatus.planned,
    byYear,
    byStatus,
    byPlatform,
    averages: members.map((member, i) => ({ member, average: mean(scores[i]), count: scores[i].length })),
    totalHours,
    top: ranked.slice(0, topSize),
    disagreements: disagreements.slice(0, topSize),
  };
}
