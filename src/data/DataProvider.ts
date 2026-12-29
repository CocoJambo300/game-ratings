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
  /** The open group and the list of all groups. Works for anyone. Other calls are about the same group. */
  getAccess(): Promise<Access>;

  /** Switches to another group of the user. */
  openGroup(id: number): Promise<Access>;

  /** Invoice for one more own group; the bot creates it once it is paid. */
  createGroupLink(sections: Section[]): Promise<string>;

  /** Starts the first own list or, if it is free, `another` one; the next step is to invite someone. */
  requestAccess(sections: Section[], another?: boolean): Promise<Access>;

  /** Changes the categories for the whole group; records of a hidden one are kept. */
  setSections(sections: Section[]): Promise<Access>;

  /** Changes the name of the open group for all its members. */
  renameGroup(name: string): Promise<Access>;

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

  /** Number of episodes in each season. Scores beyond them are hidden, not deleted. */
  setSeasons(gameId: number, seasons: number[]): Promise<Game>;

  /** Sets (or removes, with null) the current user's score of one episode. */
  rateEpisode(gameId: number, season: number, episode: number, score: number | null): Promise<Game>;

  /** Stores an already compressed image and returns its ids. */
  uploadCover(image: Blob): Promise<UploadedCover>;

  /** Image bytes for an uploaded cover id. */
  getCoverImage(fileId: string): Promise<Blob>;
}
