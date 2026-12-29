// Everything that happens before a person reaches the list: request, approval,
// invitation, leaving. Other actions go to service.ts with the caller's own group.

import {
  ALL_SECTIONS,
  displayName,
  hasPlus,
  inviteLink,
  limitsOf,
  PLUS_LIMITS,
  PLUS_STARS,
  parseSections,
  sectionsText,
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
  | { status: 'none' | 'pending' | 'rejected' }
  | { status: 'invite'; link: string }
  | {
      status: 'ready';
      session: Session;
      canLeave: boolean;
      plus: boolean;
      stars: number;
      limits: Limits;
      sections: string[];
    };

export interface AccessDeps {
  groups: Groups;
  /** Storage limited to one group. */
  repoFor(group: Group): Repo;
  /** ALLOWED_USERS: members of the home group; the first one approves requests. */
  owners: [Member, Member] | null;
  telegram: Telegram;
  notify: Notify;
  removeCovers(groupId: number): Promise<void>;
}

function sessionOf(group: Group | null, userId: number): Session | null {
  if (group?.status !== 'approved' || group.members.length !== 2) return null;
  return sessionFor([group.members[0], group.members[1]], userId);
}

export function accessOf(group: Group | null, userId: number): Access {
  if (!group) return { status: 'none' };
  if (group.status !== 'approved') return { status: group.status };
  const session = sessionOf(group, userId);
  if (session)
    return {
      status: 'ready',
      session,
      canLeave: !group.home,
      plus: hasPlus(group),
      stars: group.stars,
      limits: limitsOf(group),
      sections: group.sections,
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
  if (!group && owners?.some((m) => m.id === user.id)) {
    await groups.ensureHome(owners);
    group = await groups.find(user.id);
  }

  switch (action) {
    case 'access':
      return accessOf(group, user.id);

    case 'requestAccess': {
      if (group) return accessOf(group, user.id);
      if (!owners) throw new ApiError('NOT_CONFIGURED', 'Сервер не настроен: заполните ALLOWED_USERS');
      // An app opened before the choice existed sends nothing: everything is on.
      const sections = input.sections === undefined ? ALL_SECTIONS : parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Выберите, что будете вести');
      const name = displayName(user);
      const groupId = await groups.request({ id: user.id, name }, sections);
      if (groupId !== null) {
        await telegram('sendMessage', {
          chat_id: owners[0].id,
          text: `🙋 Заявка на доступ\n${name}${user.username ? ` (@${user.username})` : ''}\nID: ${user.id}\nХочет вести: ${sectionsText(sections)}`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Одобрить', callback_data: `ok:${groupId}` },
                { text: '❌ Отклонить', callback_data: `no:${groupId}` },
              ],
            ],
          },
        });
      }
      return accessOf(await groups.find(user.id), user.id);
    }

    case 'setSections': {
      if (!group || !sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const sections = parseSections(input.sections);
      if (!sections) throw new ApiError('VALIDATION', 'Оставьте хотя бы один раздел');
      await groups.setSections(group.id, sections);
      return accessOf({ ...group, sections }, user.id);
    }

    case 'leaveGroup': {
      const left = await groups.leave(user.id);
      if (!left) throw new ApiError('VALIDATION', 'Выйти из этого списка нельзя');
      if (left.deleted) {
        // The list is already gone: leftover files must not turn it into an error.
        await deps.removeCovers(left.groupId).catch((e) => console.error('covers cleanup failed', left.groupId, e));
      } else {
        const partner = group?.members.find((m) => m.id !== user.id);
        if (partner)
          deps.notify(partner.id, '👋 Партнёр вышел из общего списка. Записи и ваши оценки остались у вас.');
      }
      return { status: 'none' } satisfies Access;
    }

    case 'supportLink': {
      if (!sessionOf(group, user.id)) throw new ApiError('FORBIDDEN', 'Нет доступа');
      const stars = input.stars;
      if (typeof stars !== 'number' || !SUPPORT_STARS.includes(stars))
        throw new ApiError('VALIDATION', 'Неверная сумма');
      // Telegram Stars: currency XTR, no payment provider.
      const url = await telegram('createInvoiceLink', {
        title: 'Поддержать автора',
        description: `Когда ваша пара наберёт ${PLUS_STARS} звёзд, лимиты навсегда вырастут до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек.`,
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
