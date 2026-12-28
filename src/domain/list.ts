import { averageScore, scoreOf } from './ratings';
import type { Game, GameStatus, ItemKind, Session } from './types';

export type SortKey = 'finished' | 'average' | 'mine' | 'partner' | 'title';

export const SORT_LABELS: Record<SortKey, string> = {
  finished: 'По дате', // the exact wording depends on the section
  average: 'По средней оценке',
  mine: 'По моей оценке',
  partner: 'По оценке партнёра',
  title: 'По названию',
};

/** Games still waiting for a score (planned ones are not played yet, so they never match): from anyone, from me, from the partner, from both. */
export type UnratedFilter = 'any' | 'mine' | 'partner' | 'both';

export const UNRATED_FILTERS: readonly UnratedFilter[] = ['any', 'mine', 'partner', 'both'];

export function unratedLabel(filter: UnratedFilter, session: Session): string {
  return {
    any: 'Ещё не оценено (все)',
    mine: 'Нет моей оценки',
    partner: `Нет оценки: ${session.partner.name}`,
    both: 'Никто не оценил',
  }[filter];
}

function isUnrated(game: Game, filter: UnratedFilter, session: Session): boolean {
  if (game.status === 'planned') return false;
  const mine = scoreOf(game, session.me.id) === null;
  const partner = scoreOf(game, session.partner.id) === null;
  return { any: mine || partner, mine, partner, both: mine && partner }[filter];
}

export interface ListFilters {
  query: string;
  /** Movies or series only; not used for games. */
  kind: ItemKind | null;
  platform: string | null;
  status: GameStatus | null;
  unrated: UnratedFilter | null;
}

export const EMPTY_FILTERS: ListFilters = { query: '', kind: null, platform: null, status: null, unrated: null };

function normalize(s: string): string {
  return s.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
}

export function filterGames(games: readonly Game[], filters: ListFilters, session: Session): Game[] {
  const q = normalize(filters.query);
  return games.filter(
    (g) =>
      (!q || normalize(g.title).includes(q)) &&
      (filters.kind === null || g.kind === filters.kind) &&
      (filters.platform === null || g.platform === filters.platform) &&
      (filters.status === null || g.status === filters.status) &&
      (filters.unrated === null || isUnrated(g, filters.unrated, session)),
  );
}

const titleCollator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

/** Compares two nullable values so that nulls always go last, whatever the direction. */
function compareNullable<T>(a: T | null, b: T | null, cmp: (x: T, y: T) => number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return cmp(a, b);
}

const desc = (x: number, y: number) => y - x;

/**
 * Sorts a copy of the list. Scores and dates go from high/new to low/old,
 * titles alphabetically; games without a value are always at the end.
 * Ties fall back to the newest finish date, then title.
 */
export function sortGames(games: readonly Game[], key: SortKey, session: Session): Game[] {
  const byTitle = (a: Game, b: Game) => titleCollator.compare(a.title, b.title);
  const byFinished = (a: Game, b: Game) =>
    compareNullable(a.finishedAt, b.finishedAt, (x, y) => (x < y ? 1 : x > y ? -1 : 0));

  const primary: (a: Game, b: Game) => number = {
    finished: byFinished,
    average: (a: Game, b: Game) => compareNullable(averageScore(a), averageScore(b), desc),
    mine: (a: Game, b: Game) =>
      compareNullable(scoreOf(a, session.me.id), scoreOf(b, session.me.id), desc),
    partner: (a: Game, b: Game) =>
      compareNullable(scoreOf(a, session.partner.id), scoreOf(b, session.partner.id), desc),
    title: byTitle,
  }[key];

  return [...games].sort((a, b) => primary(a, b) || byFinished(a, b) || byTitle(a, b));
}

/** Default platforms plus every platform already used, without duplicates. */
export function knownPlatforms(games: readonly Game[], defaults: readonly string[]): string[] {
  const seen = new Set(defaults);
  const extra: string[] = [];
  for (const g of games) {
    if (g.platform && !seen.has(g.platform)) {
      seen.add(g.platform);
      extra.push(g.platform);
    }
  }
  return [...defaults, ...extra.sort((a, b) => titleCollator.compare(a, b))];
}

/** Platforms that occur in the list, for the filter. */
export function usedPlatforms(games: readonly Game[]): string[] {
  return [...new Set(games.map((g) => g.platform).filter(Boolean))].sort((a, b) => titleCollator.compare(a, b));
}
