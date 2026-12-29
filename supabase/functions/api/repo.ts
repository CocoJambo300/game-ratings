// Storage interface used by the service. Rows use the database's snake_case names.
// supabaseRepo.ts implements it with supabase-js; tests use an in-memory fake.

export interface RatingRow {
  game_id: number;
  user_id: number;
  score: number | null;
  comment: string | null;
  /** Emoji left by the other member. */
  reaction: string | null;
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
  /** Sets the reaction on `userId`'s rating. Returns false if there is no such rating. */
  setReaction(gameId: number, userId: number, reaction: string | null): Promise<boolean>;

  /** Stores an image in the private bucket under `path`. */
  uploadCover(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** Short-lived signed URL of a stored cover. */
  coverUrl(path: string): Promise<string>;
  removeCover(path: string): Promise<void>;
}
