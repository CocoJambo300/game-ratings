// Storage interface used by the service. Rows use the database's snake_case names.
// supabaseRepo.ts implements it with supabase-js; tests use an in-memory fake.

export interface RatingRow {
  id: number;
  game_id: number;
  user_id: number;
  score: number | null;
  comment: string | null;
  /** At most one from each of the other members. */
  reactions: { user_id: number; emoji: string }[];
  updated_at: string;
}

export interface GameRow {
  id: number;
  /** 'game' | 'movie' | 'series' */
  kind: string;
  title: string;
  platform: string;
  finished_at: string | null;
  status: string;
  hours: number | null;
  cover_url: string | null;
  cover_file_id: string | null;
  cover_thumb_file_id: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  ratings: RatingRow[];
  /** Number of episodes in each season of a series. */
  seasons: number[];
  episode_ratings: { user_id: number; season: number; scores: (number | null)[] }[];
}

export interface RepoLimits {
  games: number;
  covers: number;
}

export type GameFields = Pick<
  GameRow,
  'kind' | 'title' | 'platform' | 'finished_at' | 'status' | 'hours' | 'cover_url' | 'cover_file_id' | 'cover_thumb_file_id'
>;

/** Data of one group: records and covers of other groups do not exist for it. */
export interface Repo {
  readonly limits: RepoLimits;
  countGames(): Promise<number>;
  /** Records with an uploaded cover. */
  countCovers(): Promise<number>;
  /** Uploaded files, including those that were never attached to a record. */
  countFiles(): Promise<number>;
  /** Deletes files older than an hour that no record uses. */
  removeUnusedFiles(): Promise<void>;
  listGames(): Promise<GameRow[]>;
  getGame(id: number): Promise<GameRow | null>;
  insertGame(fields: GameFields, createdBy: number): Promise<number>;
  /** Returns false if the game does not exist. */
  updateGame(id: number, fields: GameFields): Promise<boolean>;
  /** Deletes the game (ratings go by ON DELETE CASCADE); returns the deleted row or null. */
  deleteGame(id: number): Promise<GameRow | null>;
  upsertRating(gameId: number, userId: number, score: number | null, comment: string | null): Promise<void>;
  /** Sets or removes (null) the reaction of `userId` to a rating found with getGame. */
  setReaction(ratingId: number, userId: number, emoji: string | null): Promise<void>;
  /** Removes everyone's reactions to a rating found with getGame. */
  clearReactions(ratingId: number): Promise<void>;
  /** The game must have been found with getGame. */
  setSeasons(gameId: number, seasons: number[]): Promise<void>;
  /** Sets or removes (null) a score; the game must have been found with getGame. */
  rateEpisode(gameId: number, userId: number, season: number, episode: number, score: number | null): Promise<void>;

  /** Stores an image in the private bucket under `path`. */
  uploadCover(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** Short-lived signed URL of a stored cover. */
  coverUrl(path: string): Promise<string>;
  removeCover(path: string): Promise<void>;
}
