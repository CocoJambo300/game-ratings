// Everything around the list itself: starting one, inviting others, leaving,
// the owner's panel. Other actions go to service.ts with the caller's own group.

import {
  ALL_SECTIONS,
  displayName,
  hasPlus,
  inviteLink,
  limitsOf,
  PLUS_LIMITS,
  PLUS_STARS,
  parseSections,
  type Group,
  type Groups,
  type Limits,
} from '../_shared/groups.ts';
import type { Telegram } from '../_shared/telegram.ts';
import { ApiError } from './errors.ts';
import type { TelegramUser } from './initData.ts';
import { sessionFor, type Member, type Session } from './members.ts';
import type { Notify } from './notify.ts';
import type { Repo } from './repo.ts';
import { handle } from './service.ts';

/** Same amounts as SUPPORT_STARS in src/domain/access.ts. */
export const SUPPORT_STARS = [50, 100, 250];

/** Same shape as Access in src/domain/access.ts. */
export type Access =
  | { status: 'none' | 'rejected' }
  | { status: 'invite'; link: string }
  | {
      status: 'ready';
      session: Session;
      /** Link for new members; null when the group is full. */
      invite: string | null;
      canLeave: boolean;
      /** Ids of the members this person may remove; empty for everyone but the creator. */
      removable: number[];
      plus: boolean;
      stars: number;
      limits: Limits;
      sections: string[];
      /** May open the panel with statistics. */
      admin: boolean;
    };

export interface AccessDeps {
  groups: Groups;
  /** Storage limited to one group. */
  repoFor(group: Group): Repo;
  /** ALLOWED_USERS: members of the home group; the first one sees the statistics. */
  owners: [Member, Member] | null;
  telegram: Telegram;
  notify: Notify;
  removeCovers(groupId: number): Promise<void>;
}

function sessionOf(group: Group | null, userId: number): Session | null {
  if (group?.status !== 'approved' || group.members.length < 2) return null;
  return sessionFor(group.members, userId);
}

/** The two from ALLOWED_USERS: their names are set by hand and they cannot leave. */
const isOwner = (owners: AccessDeps['owners'], userId: number) => owners?.some((m) => m.id === userId) ?? false;

function accessOf(group: Group | null, userId: number, owners: AccessDeps['owners']): Access {
  if (!group) return { status: 'none' };
  if (group.status !== 'approved') return { status: group.status };
  const session = sessionOf(group, userId);
  if (session)
    return {
      status: 'ready',
      // An app opened before groups of five still reads `partner`.
      session: { ...session, partner: session.others[0] } as Session,
      invite: group.inviteCode && inviteLink(group.inviteCode),
      canLeave: !isOwner(owners, userId),
      removable:
        group.creatorId === userId ? session.others.map((m) => m.id).filter((id) => !isOwner(owners, id)) : [],
      plus: hasPlus(group),
      stars: group.stars,
      limits: limitsOf(group),
      sections: group.sections,
      admin: owners?.[0].id === userId,
    };
  return { status: 'invite', link: inviteLink(group.inviteCode ?? '') };
}

export async function dispatch(
  action: string,
  input: Record<string, unknown>,
  user: TelegramUser,
  deps: AccessDeps,
): Promise<unknown> {
  const { groups, owners, telegram } = deps;
  let group = await groups.find(user.id);
  if (!group && owners && isOwner(owners, user.id)) {
    await groups.ensureHome(owners);
    group = await groups.find(user.id);
  }

  switch (action) {
    case 'access': {
      // Usernames change; the owners' names are set by hand.
      const me = group?.members.find((m) => m.id === user.id);
      const name = displayName(user);
      if (group && !isOwner(owners, user.id) && me && me.name !== name) {
        await groups.rename(user.id, name);
        me.name = name;
      }
      return accessOf(group, user.id, owners);
    }

    case 'adminStats':
      if (owners?.[0].id !== user.id) throw new ApiError('FORBIDDEN', 'Нет доступа');
      return groups.stats();

    // Named so since the time when new lists had to be approved.
    case 'requestAccess': {
      if (group) return accessOf(group, user.id, owners);
      // An app opened before the choice existed sends nothing: everything is on.
      const sections = input.sections === undefined ? ALL_SECTIONS : parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Выберите, что будете вести');
      await groups.create({ id: user.id, name: displayName(user) }, sections);
      return accessOf(await groups.find(user.id), user.id, owners);
    }

    case 'setSections': {
      if (!group || !sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const sections = parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Оставьте хотя бы один раздел');
      await groups.setSections(group.id, sections);
      return accessOf({ ...group, sections }, user.id, owners);
    }

    case 'leaveGroup': {
      const left = await groups.leave(user.id);
      if (!left) throw new ApiError('VALIDATION', 'Выйти из этого списка нельзя');
      if (left.deleted) {
        // The list is already gone: leftover files must not turn it into an error.
        await deps.removeCovers(left.groupId).catch((e) => console.error('covers cleanup failed', left.groupId, e));
      } else {
        const name = group?.members.find((m) => m.id === user.id)?.name;
        for (const m of group?.members ?? [])
          if (m.id !== user.id)
            deps.notify(m.id, `👋 ${name}: больше не в общем списке. Записи и ваши оценки остались.`);
      }
      return { status: 'none' } satisfies Access;
    }

    case 'removeMember': {
      if (group?.creatorId !== user.id)
        throw new ApiError('VALIDATION', 'Удалять участников может только создатель группы');
      const removed = group.members.find((m) => m.id === input.userId);
      if (!removed || !(await groups.remove(user.id, removed.id)))
        throw new ApiError('VALIDATION', 'Этого участника удалить нельзя');
      deps.notify(removed.id, '👋 Создатель группы убрал вас из общего списка.');
      for (const m of group.members)
        if (m.id !== user.id && m.id !== removed.id)
          deps.notify(m.id, `👋 ${removed.name}: больше не в общем списке.`);
      return accessOf(await groups.find(user.id), user.id, owners);
    }

    case 'supportLink': {
      if (!sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const stars = input.stars;
      if (typeof stars !== 'number' || !SUPPORT_STARS.includes(stars))
        throw new ApiError('VALIDATION', 'Неверная сумма');
      // Telegram Stars: currency XTR, no payment provider.
      const url = await telegram('createInvoiceLink', {
        title: 'Поддержать автора',
        description: `Когда ваша группа наберёт ${PLUS_STARS} звёзд, лимиты навсегда вырастут до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек.`,
        payload: 'support',
        currency: 'XTR',
        prices: [{ label: 'Поддержка', amount: stars }],
      });
      if (typeof url !== 'string') throw new ApiError('INTERNAL', 'Не удалось создать счёт. Попробуйте позже.');
      return { url };
    }
  }

  const session = sessionOf(group, user.id);
  if (!group || !session) throw new ApiError('FORBIDDEN', 'Нет доступа');
  return handle(action, input, session, deps.repoFor(group), deps.notify);
}
