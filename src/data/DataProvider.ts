import type { Access } from '../domain/access';
import type { GroupStats } from '../domain/admin';
import type { Section } from '../domain/sections';
import type { Game, GameInput, RatingInput, Reaction, UploadedCover, UserId } from '../domain/types';

/**
 * The only way the UI talks to storage. Implementations:
 *  - ServerlessProvider — Telegram Serverless endpoints (production);
 *  - MockProvider       — in-browser localStorage, for development outside Telegram;
 *  - SupabaseProvider   — fallback plan (GitHub Pages + Supabase), not implemented yet.
 *
 * Every method rejects with AccessDeniedError when Telegram's data is missing or
 * stale, or the current user has no shared list yet, and with DataError for any other failure.
 */
export interface DataProvider {
  /** Whether the user has a shared list and with whom. Works for anyone. */
  getAccess(): Promise<Access>;

  /** Starts a new list; the next step is to invite someone. */
  requestAccess(sections: Section[]): Promise<Access>;

  /** Changes the categories for the whole group; records of a hidden one are kept. */
  setSections(sections: Section[]): Promise<Access>;

  /** Leaves the shared list; the last one to leave deletes it. */
  leaveGroup(): Promise<Access>;

  /** Removes a member with their ratings and reactions; only for the creator of the group. */
  removeMember(userId: UserId): Promise<Access>;

  /** All lists in numbers; only for the owner of the app. */
  getAdminStats(): Promise<GroupStats[]>;

  /** Link of a Telegram Stars invoice. */
  createSupportLink(stars: number): Promise<string>;

  /** All games with everyone's ratings. The list is small, so it is loaded whole. */
  listGames(): Promise<Game[]>;

  /** Creates a game; optionally sets the current user's rating in the same call. */
  createGame(input: GameInput, myRating: RatingInput | null): Promise<Game>;

  updateGame(id: number, input: GameInput): Promise<Game>;

  /** Deletes the game together with its ratings. */
  deleteGame(id: number): Promise<void>;

  /** Sets the current user's own score and comment. Returns the updated game. */
  setMyRating(gameId: number, rating: RatingInput): Promise<Game>;

  /** Sets (or removes, with null) the current user's reaction to `userId`'s rating. */
  setReaction(gameId: number, userId: UserId, reaction: Reaction | null): Promise<Game>;

  /** Stores an already compressed image and returns its ids. */
  uploadCover(image: Blob): Promise<UploadedCover>;

  /** Image bytes for an uploaded cover id. */
  getCoverImage(fileId: string): Promise<Blob>;
}
