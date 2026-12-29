import { averageScore, scoreOf } from './ratings';
import type { Game, GameStatus, ItemKind, Session, UserId } from './types';

/** One of the other members in a sort or filter option. */
type MemberKey = `member:${UserId}`;
const memberKey = (id: UserId): MemberKey => `member:${id}`;
const idOf = (key: MemberKey): UserId => Number(key.slice('member:'.length));

export type SortKey = 'finished' | 'average' | 'mine' | 'title' | MemberKey;

export interface Option<T> {
  key: T;
  label: string;
}

/** `byDate` is worded differently in every section. */
export function sortOptions(session: Session, byDate: string): Option<SortKey>[] {
  return [
    { key: 'finished', label: byDate },
    { key: 'average', label: 'По средней оценке' },
    { key: 'mine', label: 'По моей оценке' },
    ...session.others.map((m) => ({ key: memberKey(m.id), label: `По оценке: ${m.name}` })),
    { key: 'title', label: 'По названию' },
  ];
}

/** Games still waiting for a score (planned ones are not played yet, so they never match): from anyone, from me, from one of the others, from everybody. */
export type UnratedFilter = 'any' | 'mine' | 'all' | MemberKey;

export function unratedOptions(session: Session): Option<UnratedFilter>[] {
  return [
    { key: 'any', label: 'Ещё не оценено (все)' },
    { key: 'mine', label: 'Нет моей оценки' },
    ...session.others.map((m) => ({ key: memberKey(m.id), label: `Нет оценки: ${m.name}` })),
    { key: 'all', label: 'Никто не оценил' },
  ];
}

function isUnrated(game: Game, filter: UnratedFilter, session: Session): boolean {
  if (game.status === 'planned') return false;
  const missing = (id: UserId) => scoreOf(game, id) === null;
  const everyone = [session.me, ...session.others].map((m) => m.id);
  if (filter === 'any') return everyone.some(missing);
  if (filter === 'all') return everyone.every(missing);
  return missing(filter === 'mine' ? session.me.id : idOf(filter));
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

  const byScoreOf = (id: UserId) => (a: Game, b: Game) => compareNullable(scoreOf(a, id), scoreOf(b, id), desc);

  const primary: (a: Game, b: Game) => number =
    key === 'finished'
      ? byFinished
      : key === 'title'
        ? byTitle
        : key === 'average'
          ? (a, b) => compareNullable(averageScore(a), averageScore(b), desc)
          : byScoreOf(key === 'mine' ? session.me.id : idOf(key));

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
