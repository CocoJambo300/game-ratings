// Domain types shared by the UI and every DataProvider implementation.
// Dates travel as strings: `finishedAt` is a calendar date 'YYYY-MM-DD',
// timestamps (createdAt/updatedAt) are ISO 8601.

export type UserId = number;

export type GameStatus = 'completed' | 'playing' | 'planned' | 'dropped';

export const GAME_STATUSES: readonly GameStatus[] = ['completed', 'playing', 'planned', 'dropped'];

/** «Кино» holds movies and series; everything else about an item works the same way. */
export type ItemKind = 'game' | 'movie' | 'series';

/** Same set as REACTIONS in supabase/functions/api/validate.ts. */
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👎'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Member {
  id: UserId;
  name: string;
}

/** Who is using the app right now and who else is in the group. */
export interface Session {
  me: Member;
  /** One to four people, in the order they joined. */
  others: Member[];
}

export interface Rating {
  userId: UserId;
  /** Integer 1–10, or null when the user left only a comment. */
  score: number | null;
  comment: string | null;
  /** Emoji from the other members, at most one from each. */
  reactions: { userId: UserId; emoji: Reaction }[];
  updatedAt: string;
}

/** A game, a movie or a series (see `kind`). */
export interface Game {
  id: number;
  kind: ItemKind;
  title: string;
  /** Platform of a game; where a movie or series was watched (may be empty). */
  platform: string;
  finishedAt: string | null;
  status: GameStatus;
  hours: number | null;
  /** Cover given as an external link. */
  coverUrl: string | null;
  /** Cover uploaded from the phone: Telegram file_id of the full-size image. */
  coverFileId: string | null;
  /** Smaller Telegram-generated copy of the uploaded cover, used in lists. */
  coverThumbFileId: string | null;
  createdBy: UserId;
  createdAt: string;
  updatedAt: string;
  /** At most one rating per member. */
  ratings: Rating[];
  /** Number of episodes in each season of a series; empty until somebody adds one. */
  seasons: number[];
  episodeRatings: EpisodeRatings[];
}

/** One person's scores in one season. */
export interface EpisodeRatings {
  userId: UserId;
  /** From 1. */
  season: number;
  /** By episode, from the first one; may be shorter than the season. */
  scores: (number | null)[];
}

/** Editable fields of a game. */
export interface GameInput {
  kind: ItemKind;
  title: string;
  platform: string;
  finishedAt: string | null;
  status: GameStatus;
  hours: number | null;
  coverUrl: string | null;
  coverFileId: string | null;
  coverThumbFileId: string | null;
}

export interface RatingInput {
  score: number | null;
  comment: string | null;
}

/** Result of uploading a cover image. */
export interface UploadedCover {
  fileId: string;
  thumbFileId: string | null;
}
