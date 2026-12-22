// Domain types shared by the UI and every DataProvider implementation.
// Dates travel as strings: `finishedAt` is a calendar date 'YYYY-MM-DD',
// timestamps (createdAt/updatedAt) are ISO 8601.

export type UserId = number;

export type GameStatus = 'completed' | 'playing' | 'planned' | 'dropped';

export const GAME_STATUSES: readonly GameStatus[] = ['completed', 'playing', 'planned', 'dropped'];

export const STATUS_LABELS: Record<GameStatus, string> = {
  completed: 'Пройдено',
  playing: 'Проходим',
  planned: 'Собираемся пройти',
  dropped: 'Брошено',
};

export const DEFAULT_PLATFORMS: readonly string[] = [
  'Switch 2',
  'Switch',
  'PC',
  'Steam Deck',
  'PS5',
  'PS4',
  'Xbox Series',
  'Mobile',
];

export interface Member {
  id: UserId;
  name: string;
}

/** Who is using the app right now and who the partner is. */
export interface Session {
  me: Member;
  partner: Member;
}

export interface Rating {
  userId: UserId;
  /** Integer 1–10, or null when the user left only a comment. */
  score: number | null;
  comment: string | null;
  updatedAt: string;
}

export interface Game {
  id: number;
  title: string;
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
}

/** Editable fields of a game. */
export interface GameInput {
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
