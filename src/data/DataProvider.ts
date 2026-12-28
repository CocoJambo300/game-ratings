import type { Game, GameInput, RatingInput, Reaction, Session, UploadedCover } from '../domain/types';

/**
 * The only way the UI talks to storage. Implementations:
 *  - ServerlessProvider — Telegram Serverless endpoints (production);
 *  - MockProvider       — in-browser localStorage, for development outside Telegram;
 *  - SupabaseProvider   — fallback plan (GitHub Pages + Supabase), not implemented yet.
 *
 * Every method rejects with AccessDeniedError when the current user is not
 * on the allow-list, and with DataError for any other failure.
 */
export interface DataProvider {
  /** Who is using the app and who the partner is. */
  getSession(): Promise<Session>;

  /** All games with both members' ratings. The list is small, so it is loaded whole. */
  listGames(): Promise<Game[]>;

  /** Creates a game; optionally sets the current user's rating in the same call. */
  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game>;

  updateGame(id: number, input: GameInput): Promise<Game>;

  /** Deletes the game together with its ratings. */
  deleteGame(id: number): Promise<void>;

  /** Sets the current user's own score and comment. Returns the updated game. */
  setMyRating(gameId: number, rating: RatingInput): Promise<Game>;

  /** Sets (or removes, with null) the current user's reaction to the partner's rating. */
  setReaction(gameId: number, reaction: Reaction | null): Promise<Game>;

  /** Stores an already compressed image and returns its ids. */
  uploadCover(image: Blob): Promise<UploadedCover>;

  /** Image bytes for an uploaded cover id. */
  getCoverImage(fileId: string): Promise<Blob>;
}
