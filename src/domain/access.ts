import type { Section } from './sections';
import type { Game, Session } from './types';

export interface Limits {
  games: number;
  /** Uploaded pictures only: covers given as a link are not limited. */
  covers: number;
}

/** How far the current person has got to a shared list. Same shape as in supabase/functions/api/access.ts. */
export type Access =
  | { status: 'none' | 'rejected' }
  /** The list is created, but the partner has not joined yet. */
  | { status: 'invite'; link: string }
  | ReadyAccess;

export interface ReadyAccess {
  status: 'ready';
  session: Session;
  canLeave: boolean;
  /** The limits are already raised. */
  plus: boolean;
  /** Total support of the couple in Telegram Stars. */
  stars: number;
  limits: Limits;
  /** Categories the couple keeps track of; never empty. */
  sections: Section[];
  /** May open the panel with statistics. */
  admin: boolean;
}

/** Same amounts as in supabase/functions/api/access.ts. */
export const SUPPORT_STARS = [50, 100, 250] as const;

/** Same numbers as in supabase/functions/_shared/groups.ts. */
export const PLUS_STARS = 250;
export const FREE_LIMITS: Limits = { games: 200, covers: 100 };
export const PLUS_LIMITS: Limits = { games: 1000, covers: 500 };

export function uploadedCovers(games: readonly Game[]): number {
  return games.filter((g) => g.coverFileId !== null).length;
}

export function shareUrl(inviteLink: string): string {
  const text = 'Давай вести общий список с оценками';
  return `https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(text)}`;
}
