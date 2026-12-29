// Everything around the list itself: starting one, inviting others, leaving,
// the owner's panel. Other actions go to service.ts with the caller's own group.

import {
  ALL_SECTIONS,
  displayName,
  hasPlus,
  inviteLink,
  limitsOf,
  MAX_FREE_GROUPS,
  PLUS_LIMITS,
  MAX_GROUP_NAME,
  PLUS_STARS,
  parseGroupName,
  parseSections,
  SUPPORT_STARS,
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

/** Actions that change something: counted, see DAILY_LIMITS. */
const WRITES = new Set([
  'createGame', 'updateGame', 'deleteGame', 'setMyRating', 'setReaction', 'setSeasons', 'rateEpisode',
  'setSections', 'renameGroup', 'leaveGroup', 'removeMember', 'supportLink', 'newGroupLink',
]);
const TOO_MANY = 'Слишком много действий за день. Попробуйте завтра.';

/** Same shape as Access in src/domain/access.ts. */
export type Access =
  | { status: 'none'; newGroupStars: number }
  | ({ status: 'rejected' } & Common)
  | ({ status: 'invite'; link: string } & Common)
  | ({
      status: 'ready';
      session: Session;
      /** Link for new members; null when the group is full. */
      invite: string | null;
      canLeave: boolean;
      /** Ids of the members this person may remove; empty for everyone but the creator. */
      removable: number[];
      plus: boolean;
      limits: Limits;
      sections: string[];
      /** May open the panel with statistics. */
      admin: boolean;
    } & Common);

interface Common {
  /** The group everything else here is about. */
  groupId: number;
  /** All groups of the person; `others` are the names of the other members. */
  groups: { id: number; name: string; sections: string[]; others: string[] }[];
  /** Price of starting one more group; 0 when it is free. */
  newGroupStars: number;
  /** Total support of the group in Telegram Stars. */
  stars: number;
}

export interface AccessDeps {
  groups: Groups;
  /** Storage limited to one group. */
  repoFor(group: Group): Repo;
  /** ALLOWED_USERS: members of the home group; the first one sees the statistics. */
  owners: [Member, Member] | null;
  telegram: Telegram;
  /** Price of the next own group (NEW_GROUP_STARS). */
  newGroupStars: number;
  /** `groupId` is the group that the button under the message opens. */
  notify(chatId: number, text: string, groupId?: number): void;
  removeCovers(groupId: number): Promise<void>;
}

function sessionOf(group: Group | null, userId: number): Session | null {
  if (group?.status !== 'approved' || group.members.length < 2) return null;
  return sessionFor(group.members, userId);
}

const FREE_NOW = 'Платить не нужно: новая группа сейчас бесплатная. Откройте приложение заново.';

const isOwner = (owners: AccessDeps['owners'], userId: number) => owners?.some((m) => m.id === userId) ?? false;
/** The two from ALLOWED_USERS in their original group: their names there are set by hand and they cannot leave it. */
const isHost = (group: Group, owners: AccessDeps['owners'], userId: number) => group.home && isOwner(owners, userId);

const hasOwnGroup = (list: Group[], userId: number) => list.some((g) => g.createdBy === userId);

function accessOf(
  group: Group | null,
  list: Group[],
  userId: number,
  owners: AccessDeps['owners'],
  newGroupStars: number,
): Access {
  if (!group) return { status: 'none', newGroupStars };
  const common: Common = {
    groupId: group.id,
    // A stable order, unlike that of `list`.
    groups: [...list]
      .sort((a, b) => a.id - b.id)
      .map((g) => ({
        id: g.id,
        name: g.name,
        sections: g.sections,
        others: g.members.filter((m) => m.id !== userId).map((m) => m.name),
      })),
    newGroupStars,
    stars: group.stars,
  };
  if (group.status !== 'approved') return { status: group.status, ...common };
  const session = sessionOf(group, userId);
  if (session)
    return {
      status: 'ready',
      ...common,
      // An app opened before groups of five still reads `partner`.
      session: { ...session, partner: session.others[0] } as Session,
      invite: group.inviteCode && inviteLink(group.inviteCode),
      canLeave: !isHost(group, owners, userId),
      removable:
        group.creatorId === userId ? session.others.map((m) => m.id).filter((id) => !isHost(group, owners, id)) : [],
      plus: hasPlus(group),
      limits: limitsOf(group),
      sections: group.sections,
      admin: owners?.[0].id === userId,
    };
  return { status: 'invite', link: inviteLink(group.inviteCode ?? ''), ...common };
}

export async function dispatch(
  action: string,
  input: Record<string, unknown>,
  user: TelegramUser,
  deps: AccessDeps,
): Promise<unknown> {
  const { groups, owners, telegram } = deps;
  let list = await groups.list(user.id);
  if (owners && isOwner(owners, user.id) && !list.some((g) => g.home)) {
    await groups.ensureHome(owners);
    list = await groups.list(user.id);
  }
  // The app names the group it shows, so nothing is ever written to another one
  // when the person has switched groups elsewhere.
  let group = (input.group === undefined ? list[0] : list.find((g) => g.id === input.group)) ?? null;

  const view = async (of: Group | null, all: Group[]) =>
    accessOf(of, all, user.id, owners, (await groups.countStarted(user.id)) > 0 ? deps.newGroupStars : 0);

  /** The state after a change; without an id, of the group opened last. */
  const accessNow = async (groupId?: number) => {
    const fresh = await groups.list(user.id);
    return view(fresh.find((g) => g.id === groupId) ?? fresh[0] ?? null, fresh);
  };

  if (WRITES.has(action) && !(await groups.useQuota(user.id, 'write'))) throw new ApiError('VALIDATION', TOO_MANY);
  if (action === 'uploadCover' && !(await groups.useQuota(user.id, 'cover'))) throw new ApiError('VALIDATION', TOO_MANY);

  switch (action) {
    case 'access': {
      // The person is no longer in the group they had open: show another one.
      group ??= list[0] ?? null;
      // Usernames change; the owners' names are set by hand.
      const me = group?.members.find((m) => m.id === user.id);
      const name = displayName(user);
      if (group && !isHost(group, owners, user.id) && me && me.name !== name) {
        await groups.rename(user.id, group.id, name);
        me.name = name;
      }
      return view(group, list);
    }

    case 'openGroup': {
      const target = list.find((g) => g.id === input.id);
      if (!target) throw new ApiError('VALIDATION', 'Вы больше не в этой группе');
      await groups.open(user.id, target.id);
      return view(target, list);
    }

    case 'adminStats':
      if (owners?.[0].id !== user.id) throw new ApiError('FORBIDDEN', 'Нет доступа');
      return groups.stats();

    // A free own group: the first one or, if they cost nothing, `another` one.
    // Named so since the time when new lists had to be approved.
    case 'requestAccess': {
      const another = input.another === true && deps.newGroupStars === 0;
      if (hasOwnGroup(list, user.id) && !another) return accessNow(group?.id);
      // An app opened before the choice existed sends nothing: everything is on.
      const sections = input.sections === undefined ? ALL_SECTIONS : parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Выберите, что будете вести');
      const started = await groups.countStarted(user.id);
      if (started > 0 && deps.newGroupStars > 0)
        throw new ApiError('VALIDATION', `Бесплатная группа у вас уже есть. Ещё одна стоит ${deps.newGroupStars} ⭐: откройте приложение заново.`);
      if (!(await groups.useQuota(user.id, 'group'))) throw new ApiError('VALIDATION', TOO_MANY);
      const id = await groups.create({ id: user.id, name: displayName(user) }, sections, started > 0 ? MAX_FREE_GROUPS : 1);
      if (id === null && started > 0)
        throw new ApiError('VALIDATION', `Своих групп может быть не больше ${MAX_FREE_GROUPS}`);
      return accessNow(id ?? undefined);
    }

    // The next own groups: the bot creates one when the payment arrives.
    case 'newGroupLink': {
      if (deps.newGroupStars === 0 || (await groups.countStarted(user.id)) === 0) throw new ApiError('VALIDATION', FREE_NOW);
      const sections = parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Выберите, что будете вести');
      const url = await telegram('createInvoiceLink', {
        title: 'Ещё одна группа',
        description: `Отдельный список со своими участниками, до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек.`,
        payload: `group:${sections.join(',')}`,
        currency: 'XTR',
        prices: [{ label: 'Новая группа', amount: deps.newGroupStars }],
      });
      if (typeof url !== 'string') throw new ApiError('INTERNAL', 'Не удалось создать счёт. Попробуйте позже.');
      return { url };
    }

    case 'setSections': {
      if (!group || !sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const sections = parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Оставьте хотя бы один раздел');
      await groups.setSections(group.id, sections);
      return accessNow(group.id);
    }

    // Like the sections, open to every member; possible before anybody has joined.
    case 'renameGroup': {
      if (group?.status !== 'approved') throw new ApiError('FORBIDDEN', 'Нет доступа');
      const name = parseGroupName(input.name);
      if (!name) throw new ApiError('VALIDATION', `Введите название, не длиннее ${MAX_GROUP_NAME} символов`);
      await groups.setName(group.id, name);
      return accessNow(group.id);
    }

    case 'leaveGroup': {
      const left = group && (await groups.leave(user.id, group.id));
      if (!left) throw new ApiError('VALIDATION', 'Выйти из этого списка нельзя');
      if (left.deleted) {
        // The list is already gone: leftover files must not turn it into an error.
        await deps.removeCovers(left.groupId).catch((e) => console.error('covers cleanup failed', left.groupId, e));
      } else {
        const name = group?.members.find((m) => m.id === user.id)?.name;
        for (const m of group?.members ?? [])
          if (m.id !== user.id)
            deps.notify(m.id, `👋 ${name}: больше не в общем списке. Записи и ваши оценки остались.`, left.groupId);
      }
      return accessNow();
    }

    case 'removeMember': {
      if (group?.creatorId !== user.id)
        throw new ApiError('VALIDATION', 'Удалять участников может только создатель группы');
      const removed = group.members.find((m) => m.id === input.userId);
      if (!removed || !(await groups.remove(user.id, removed.id, group.id)))
        throw new ApiError('VALIDATION', 'Этого участника удалить нельзя');
      deps.notify(removed.id, '👋 Создатель группы убрал вас из общего списка.');
      for (const m of group.members)
        if (m.id !== user.id && m.id !== removed.id)
          deps.notify(m.id, `👋 ${removed.name}: больше не в общем списке.`, group.id);
      return accessNow(group.id);
    }

    case 'supportLink': {
      if (!group || !sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const stars = input.stars;
      if (typeof stars !== 'number' || !SUPPORT_STARS.includes(stars))
        throw new ApiError('VALIDATION', 'Неверная сумма');
      // Telegram Stars: currency XTR, no payment provider.
      const url = await telegram('createInvoiceLink', {
        title: 'Поддержать автора',
        description: `Когда ваша группа наберёт ${PLUS_STARS} звёзд, лимиты вырастут до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек.`,
        payload: `support:${group.id}`,
        currency: 'XTR',
        prices: [{ label: 'Поддержка', amount: stars }],
      });
      if (typeof url !== 'string') throw new ApiError('INTERNAL', 'Не удалось создать счёт. Попробуйте позже.');
      return { url };
    }
  }

  const session = sessionOf(group, user.id);
  if (!group || !session) throw new ApiError('FORBIDDEN', 'Нет доступа');
  const notify: Notify = (chatId, text) => deps.notify(chatId, text, group.id);
  return handle(action, input, session, deps.repoFor(group), notify);
}
