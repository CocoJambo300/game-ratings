// Who belongs to which group. A group is up to MAX_MEMBERS people with
// their own list; anyone can start one and invite others.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Member } from '../api/members.ts';

export const BOT_USERNAME = 'ratings_GE_bot';

/** 'rejected' — closed by the owner of the app. */
export type GroupStatus = 'approved' | 'rejected';
/** Same number as in src/domain/access.ts and in the SQL function join_group. */
export const MAX_MEMBERS = 5;
/** Categories a group can keep track of. Same keys as SECTIONS in src/domain/sections.ts. */
export const SECTION_LABELS: Record<string, string> = { games: 'Игры', cinema: 'Кино' };
export const ALL_SECTIONS = Object.keys(SECTION_LABELS);

/** Known sections without repeats in the usual order, or null if nothing valid is chosen. */
export function parseSections(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const chosen = ALL_SECTIONS.filter((s) => raw.includes(s));
  return chosen.length > 0 ? chosen : null;
}

export function sectionsText(sections: string[]): string {
  return sections.map((s) => SECTION_LABELS[s] ?? s).join(', ');
}

export type JoinResult = 'ok' | 'invalid' | 'already' | 'busy';

export interface Group {
  id: number;
  status: GroupStatus;
  /** The original list of the owner and their partner (ALLOWED_USERS). */
  home: boolean;
  /** Works for everyone until the group is full (then null); changes when somebody leaves. */
  inviteCode: string | null;
  members: Member[];
  /** Who has been in the group longest: may remove others. Same rule as in the SQL function remove_member. */
  creatorId: number;
  /** Total support of the group in Telegram Stars. */
  stars: number;
  sections: string[];
}

export interface Limits {
  games: number;
  /** Uploaded pictures only: covers given as a link are not limited. */
  covers: number;
}

/** This much support in total raises the limits for good. */
export const PLUS_STARS = 250;
export const FREE_LIMITS: Limits = { games: 200, covers: 100 };
export const PLUS_LIMITS: Limits = { games: 1000, covers: 500 };

export function hasPlus(group: Pick<Group, 'home' | 'stars'>): boolean {
  return group.home || group.stars >= PLUS_STARS;
}

export function limitsOf(group: Pick<Group, 'home' | 'stars'>): Limits {
  return hasPlus(group) ? PLUS_LIMITS : FREE_LIMITS;
}

/** Numbers for the owner's panel. Same shape as in src/domain/admin.ts. */
export interface GroupStats {
  id: number;
  createdAt: string;
  home: boolean;
  members: string[];
  games: number;
  cinema: number;
  covers: number;
  stars: number;
  lastActivity: string | null;
}

export interface Groups {
  find(userId: number): Promise<Group | null>;
  /** Adds the two ALLOWED_USERS to the home group (safe to repeat). */
  ensureHome(members: [Member, Member]): Promise<void>;
  /** Id of the new group, or null if the person already has one. */
  create(user: Member, sections: string[]): Promise<number | null>;
  setSections(groupId: number, sections: string[]): Promise<void>;
  rename(userId: number, name: string): Promise<void>;
  stats(): Promise<GroupStats[]>;
  findByInvite(code: string): Promise<Group | null>;
  join(code: string, user: Member): Promise<JoinResult>;
  leave(userId: number): Promise<{ groupId: number; deleted: boolean } | null>;
  /** Removes a member on behalf of the creator; false when it is not allowed. */
  remove(creatorId: number, userId: number): Promise<boolean>;
  /** Returns false if this payment has already been counted. */
  recordPayment(chargeId: string, userId: number, stars: number): Promise<boolean>;
  /** Cheap query for the keep-alive ping. */
  ping(): Promise<void>;
}

export function inviteLink(code: string): string {
  return `https://t.me/${BOT_USERNAME}?start=${code}`;
}

/** Same text as in src/domain/access.ts. */
export const INVITE_NOTE = 'Все, кто перейдёт по этой ссылке, станут участниками вашей группы. Будьте аккуратны.';

/** Telegram's own "choose a chat" screen. Same as shareUrl in src/domain/access.ts. */
export function shareUrl(link: string): string {
  const text = 'Давай вести общий список с оценками';
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

/** @username, or the first name for people without one. The home group has its names in ALLOWED_USERS. */
export function displayName(user: { first_name?: string; username?: string }): string {
  if (user.username) return `@${user.username}`;
  return [...(user.first_name ?? '').trim()].slice(0, 32).join('') || 'Без имени';
}

const COLUMNS = 'id, status, home, invite_code, sections, members (user_id, name, slot, joined_at), payments (stars)';

interface Row {
  id: number;
  status: GroupStatus;
  home: boolean;
  invite_code: string | null;
  sections: string[];
  members: { user_id: number; name: string; slot: number; joined_at: string }[];
  payments: { stars: number }[];
}

interface StatsRow extends Omit<GroupStats, 'createdAt' | 'lastActivity'> {
  created_at: string;
  last_activity: string | null;
}

function toGroup(row: Row): Group {
  const members = [...row.members].sort((a, b) => a.slot - b.slot);
  return {
    id: row.id,
    status: row.status,
    home: row.home,
    inviteCode: row.invite_code,
    sections: row.sections,
    creatorId: members.reduce((a, b) => (b.joined_at < a.joined_at ? b : a)).user_id,
    members: members.map((m) => ({ id: m.user_id, name: m.name })),
    stars: row.payments.reduce((sum, p) => sum + p.stars, 0),
  };
}

export function createGroups(db: SupabaseClient): Groups {
  const check = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };
  const one = async (column: 'id' | 'invite_code', value: number | string) => {
    const { data, error } = await db.from('groups').select(COLUMNS).eq(column, value).maybeSingle();
    check('group', error);
    return data ? toGroup(data as unknown as Row) : null;
  };

  return {
    async find(userId) {
      const { data, error } = await db.from('members').select('group_id').eq('user_id', userId).maybeSingle();
      check('member', error);
      return data ? one('id', (data as { group_id: number }).group_id) : null;
    },
    async ensureHome(members) {
      const { data, error } = await db.from('groups').select('id').eq('home', true).single();
      check('home', error);
      const group_id = (data as { id: number }).id;
      const rows = members.map((m, i) => ({ user_id: m.id, group_id, slot: i + 1, name: m.name }));
      const res = await db.from('members').upsert(rows, { onConflict: 'user_id', ignoreDuplicates: true });
      check('ensureHome', res.error);
    },
    async create(user, sections) {
      const { data, error } = await db.rpc('request_group', {
        p_user: user.id,
        p_name: user.name,
        p_sections: sections,
      });
      check('request_group', error);
      return data as number | null;
    },
    async setSections(groupId, sections) {
      const { error } = await db.from('groups').update({ sections }).eq('id', groupId);
      check('setSections', error);
    },
    async rename(userId, name) {
      const { error } = await db.from('members').update({ name }).eq('user_id', userId);
      check('rename', error);
    },
    async stats() {
      const { data, error } = await db.rpc('admin_stats');
      check('admin_stats', error);
      return (data as StatsRow[]).map((g) => ({
        id: g.id,
        createdAt: g.created_at,
        home: g.home,
        members: g.members,
        games: g.games,
        cinema: g.cinema,
        covers: g.covers,
        stars: g.stars,
        lastActivity: g.last_activity,
      }));
    },
    async findByInvite(code) {
      const group = await one('invite_code', code);
      return group?.status === 'approved' ? group : null;
    },
    async join(code, user) {
      const { data, error } = await db.rpc('join_group', { p_code: code, p_user: user.id, p_name: user.name });
      check('join_group', error);
      return data as JoinResult;
    },
    async leave(userId) {
      const { data, error } = await db.rpc('leave_group', { p_user: userId });
      check('leave_group', error);
      const res = data as { group_id: number; deleted: boolean } | null;
      return res && { groupId: res.group_id, deleted: res.deleted };
    },
    async remove(creatorId, userId) {
      const { data, error } = await db.rpc('remove_member', { p_creator: creatorId, p_user: userId });
      check('remove_member', error);
      return data !== null;
    },
    async recordPayment(chargeId, userId, stars) {
      const { data, error } = await db.rpc('record_payment', { p_charge: chargeId, p_user: userId, p_stars: stars });
      check('record_payment', error);
      return data as boolean;
    },
    async ping() {
      const { error } = await db.from('groups').select('id').limit(1);
      check('ping', error);
    },
  };
}
