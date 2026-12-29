// Who belongs to which group. A group is up to MAX_MEMBERS people with
// their own list; anyone can start one and invite others. A person can be in
// several groups: joining is free, starting a second own group can be paid.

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

/** Same number as in src/domain/access.ts and in the check of groups.name. */
export const MAX_GROUP_NAME = 30;

/** A name in one line, or null if there is nothing to show or it is too long. */
export function parseGroupName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) && [...name].length <= MAX_GROUP_NAME ? name : null;
}

export type JoinResult = 'ok' | 'invalid' | 'already';

export interface Group {
  id: number;
  /** «Группа N» until somebody renames it. */
  name: string;
  status: GroupStatus;
  /** The original list of the owner and their partner (ALLOWED_USERS). */
  home: boolean;
  /** Works for everyone until the group is full (then null); changes when somebody leaves. */
  inviteCode: string | null;
  members: Member[];
  /** Who has been in the group longest: may remove others. Same rule as in the SQL function remove_member. */
  creatorId: number;
  /** Who started the group; stays the same after they leave. */
  createdBy: number;
  /** Total support of the group in Telegram Stars. */
  stars: number;
  sections: string[];
}

export interface Limits {
  games: number;
  /** Uploaded pictures only: covers given as a link are not limited. */
  covers: number;
}

/** Price of every own group after the first one; 0 makes them free. */
export const NEW_GROUP_STARS = 250;
/** While they are free, a person can be in this many groups they have started. */
export const MAX_FREE_GROUPS = 3;
/** Amounts of support on offer. Same as in src/domain/access.ts. */
export const SUPPORT_STARS = [50, 100, 250];
/** What one person may do in a day: far more than anybody needs, but not without end. */
export const DAILY_LIMITS = { write: 2000, cover: 300, group: 5, question: 5 } as const;
/** This much support in total raises the limits. */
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
  name: string;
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
  /** All groups of a person, the one opened last goes first. */
  list(userId: number): Promise<Group[]>;
  /** Makes the group the first one in `list`. */
  open(userId: number, groupId: number): Promise<void>;
  /** Adds the two ALLOWED_USERS to the home group (safe to repeat). */
  ensureHome(members: [Member, Member]): Promise<void>;
  /** Id of the new free group, or null if the person has already started `max` of them. */
  create(user: Member, sections: string[], max: number): Promise<number | null>;
  setSections(groupId: number, sections: string[]): Promise<void>;
  setName(groupId: number, name: string): Promise<void>;
  /** Groups the person has started that still exist, even if they have left them. */
  countStarted(userId: number): Promise<number>;
  /** Counts one more action of today; false when there have been too many. */
  useQuota(userId: number, kind: keyof typeof DAILY_LIMITS): Promise<boolean>;
  /** Creates a group that has been paid for; null if this payment has already been counted. */
  createPaid(chargeId: string, user: Member, stars: number, sections: string[]): Promise<number | null>;
  /** Changes the name of a member. */
  rename(userId: number, groupId: number, name: string): Promise<void>;
  stats(): Promise<GroupStats[]>;
  findByInvite(code: string): Promise<Group | null>;
  join(code: string, user: Member): Promise<JoinResult>;
  leave(userId: number, groupId: number): Promise<{ groupId: number; deleted: boolean } | null>;
  /** Removes a member on behalf of the creator; false when it is not allowed. */
  remove(creatorId: number, userId: number, groupId: number): Promise<boolean>;
  /** Returns false if this payment has already been counted. */
  recordPayment(chargeId: string, userId: number, stars: number, groupId?: number): Promise<boolean>;
  /** Takes a refunded payment away from its group; false if it is unknown or already refunded. */
  refund(chargeId: string): Promise<boolean>;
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

const COLUMNS = 'id, name, status, home, invite_code, created_by, sections, members (user_id, name, slot, joined_at), payments (stars)';

interface Row {
  id: number;
  name: string;
  status: GroupStatus;
  home: boolean;
  invite_code: string | null;
  created_by: number | null;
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
  const creatorId = members.reduce((a, b) => (b.joined_at < a.joined_at ? b : a)).user_id;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    home: row.home,
    inviteCode: row.invite_code,
    sections: row.sections,
    creatorId,
    createdBy: row.created_by ?? creatorId,
    members: members.map((m) => ({ id: m.user_id, name: m.name })),
    stars: row.payments.reduce((sum, p) => sum + p.stars, 0),
  };
}

export function createGroups(db: SupabaseClient): Groups {
  const check = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };

  return {
    async list(userId) {
      const mine = await db.from('members').select('group_id').eq('user_id', userId).order('opened_at', { ascending: false });
      check('memberships', mine.error);
      const ids = (mine.data as { group_id: number }[]).map((m) => m.group_id);
      if (ids.length === 0) return [];
      const { data, error } = await db.from('groups').select(COLUMNS).in('id', ids);
      check('groups', error);
      return (data as unknown as Row[]).map(toGroup).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    },
    async open(userId, groupId) {
      const { error } = await db
        .from('members')
        .update({ opened_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('group_id', groupId);
      check('open', error);
    },
    async ensureHome(members) {
      const { data, error } = await db.from('groups').select('id').eq('home', true).single();
      check('home', error);
      const group_id = (data as { id: number }).id;
      const rows = members.map((m, i) => ({ user_id: m.id, group_id, slot: i + 1, name: m.name }));
      const res = await db.from('members').upsert(rows, { onConflict: 'user_id,group_id', ignoreDuplicates: true });
      check('ensureHome', res.error);
    },
    async create(user, sections, max) {
      const { data, error } = await db.rpc('request_group', {
        p_user: user.id,
        p_name: user.name,
        p_sections: sections,
        p_max: max,
      });
      check('request_group', error);
      return data as number | null;
    },
    async setSections(groupId, sections) {
      const { error } = await db.from('groups').update({ sections }).eq('id', groupId);
      check('setSections', error);
    },
    async setName(groupId, name) {
      const { error } = await db.from('groups').update({ name }).eq('id', groupId);
      check('setName', error);
    },
    async countStarted(userId) {
      const { count, error } = await db.from('groups').select('id', { count: 'exact', head: true }).eq('created_by', userId);
      check('countStarted', error);
      return count ?? 0;
    },
    async useQuota(userId, kind) {
      const { data, error } = await db.rpc('use_quota', { p_user: userId, p_kind: kind, p_max: DAILY_LIMITS[kind] });
      check('use_quota', error);
      return data as boolean;
    },
    async createPaid(chargeId, user, stars, sections) {
      const { data, error } = await db.rpc('create_paid_group', {
        p_charge: chargeId,
        p_user: user.id,
        p_name: user.name,
        p_stars: stars,
        p_sections: sections,
      });
      check('create_paid_group', error);
      return data as number | null;
    },
    async rename(userId, groupId, name) {
      const { error } = await db.from('members').update({ name }).eq('user_id', userId).eq('group_id', groupId);
      check('rename', error);
    },
    async stats() {
      const { data, error } = await db.rpc('admin_stats');
      check('admin_stats', error);
      return (data as StatsRow[]).map((g) => ({
        id: g.id,
        name: g.name,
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
      const { data, error } = await db.from('groups').select(COLUMNS).eq('invite_code', code).maybeSingle();
      check('group', error);
      const group = data && toGroup(data as unknown as Row);
      return group?.status === 'approved' ? group : null;
    },
    async join(code, user) {
      const { data, error } = await db.rpc('join_group', { p_code: code, p_user: user.id, p_name: user.name });
      check('join_group', error);
      return data as JoinResult;
    },
    async leave(userId, groupId) {
      const { data, error } = await db.rpc('leave_group', { p_user: userId, p_group: groupId });
      check('leave_group', error);
      const res = data as { group_id: number; deleted: boolean } | null;
      return res && { groupId: res.group_id, deleted: res.deleted };
    },
    async remove(creatorId, userId, groupId) {
      const { data, error } = await db.rpc('remove_member', { p_creator: creatorId, p_user: userId, p_group: groupId });
      check('remove_member', error);
      return data as boolean;
    },
    async recordPayment(chargeId, userId, stars, groupId) {
      const { data, error } = await db.rpc('record_payment', {
        p_charge: chargeId,
        p_user: userId,
        p_stars: stars,
        p_group: groupId ?? null,
      });
      check('record_payment', error);
      return data as boolean;
    },
    async refund(chargeId) {
      const { data, error } = await db
        .from('payments')
        .update({ group_id: null, refunded_at: new Date().toISOString() })
        .eq('charge_id', chargeId)
        .is('refunded_at', null)
        .select('charge_id');
      check('refund', error);
      return (data ?? []).length > 0;
    },
    async ping() {
      const { error } = await db.from('groups').select('id').limit(1);
      check('ping', error);
    },
  };
}
