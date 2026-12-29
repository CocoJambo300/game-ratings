import { SECTION_TEXT, type Section } from './sections';
import type { Game, Session, UserId } from './types';

export interface Limits {
  games: number;
  /** Uploaded pictures only: covers given as a link are not limited. */
  covers: number;
}

/** How far the current person has got to a shared list. Same shape as in supabase/functions/api/access.ts. */
export type Access =
  /** `newGroupStars` is not 0 if they have already had their free group and it still exists. */
  | { status: 'none'; newGroupStars: number }
  | ({ status: 'rejected' } & GroupAccess)
  /** The list is created, but nobody else has joined yet. */
  | ({ status: 'invite'; link: string } & GroupAccess)
  | ReadyAccess;

export interface GroupInfo {
  id: number;
  name: string;
  sections: Section[];
  /** Names of the other members. */
  others: string[];
}

interface GroupAccess {
  /** The open group. */
  groupId: number;
  /** All groups of the person. */
  groups: GroupInfo[];
  /** Price of starting one more group; 0 when it is free. */
  newGroupStars: number;
  /** Total support of the group in Telegram Stars. */
  stars: number;
}

/** One line for the switcher. Two groups may have the same name, so the members are there too. */
export function groupLabel(group: GroupInfo): string {
  const sections = group.sections.map((s) => SECTION_TEXT[s].tab).join(', ');
  return [group.name, sections, group.others.join(', ') || 'пока только вы'].join(' · ');
}

/** Same number as in supabase/functions/_shared/groups.ts. */
export const MAX_GROUP_NAME = 30;

export interface ReadyAccess extends GroupAccess {
  status: 'ready';
  session: Session;
  /** Link for new members; null when the group is full. */
  invite: string | null;
  canLeave: boolean;
  /** Members this person may remove; empty for everyone but the creator of the group. */
  removable: UserId[];
  /** The limits are already raised. */
  plus: boolean;
  limits: Limits;
  /** Categories the group keeps track of; never empty. */
  sections: Section[];
  /** May open the panel with statistics. */
  admin: boolean;
}

/** Same number as in supabase/functions/_shared/groups.ts. */
export const MAX_MEMBERS = 5;

/** Same amounts as in supabase/functions/_shared/groups.ts. */
export const SUPPORT_STARS = [50, 100, 250] as const;

/** Same numbers as in supabase/functions/_shared/groups.ts. */
export const PLUS_STARS = 250;
export const FREE_LIMITS: Limits = { games: 200, covers: 100 };
export const PLUS_LIMITS: Limits = { games: 1000, covers: 500 };

export function uploadedCovers(games: readonly Game[]): number {
  return games.filter((g) => g.coverFileId !== null).length;
}

/** Same text as in supabase/functions/_shared/groups.ts. */
export const INVITE_NOTE = 'Все, кто перейдёт по этой ссылке, станут участниками вашей группы. Будьте аккуратны.';

export function shareUrl(inviteLink: string): string {
  const text = 'Давай вести общий список с оценками';
  return `https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(text)}`;
}
