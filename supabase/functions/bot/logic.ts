// What the bot answers. Pure of HTTP, so it is unit-tested with fakes.

import {
  ALL_SECTIONS,
  displayName,
  INVITE_NOTE,
  inviteLink,
  MAX_MEMBERS,
  parseSections,
  PLUS_LIMITS,
  PLUS_STARS,
  sectionsText,
  shareUrl,
  type Group,
  type Groups,
} from '../_shared/groups.ts';
import { openAppMarkup, type Telegram } from '../_shared/telegram.ts';
import type { Member } from '../api/members.ts';

export interface BotDeps {
  groups: Groups;
  telegram: Telegram;
  webAppUrl: string;
  /** ALLOWED_USERS: the first one gets questions and news about payments. */
  owners: [Member, Member] | null;
}

interface User {
  id: number;
  first_name?: string;
  username?: string;
}
interface Message {
  message_id: number;
  chat: { id: number; type: string };
  from?: User;
  text?: string;
  successful_payment?: { total_amount: number; telegram_payment_charge_id: string; invoice_payload: string };
}
export interface Update {
  message?: Message;
  callback_query?: { id: string; from: User; data?: string; message?: Message };
  pre_checkout_query?: { id: string; invoice_payload: string };
}

/** Invoices of api/access.ts: support of a group ("support" in older ones) and one more group with its sections. */
const SUPPORT_RE = /^support(?::(\d+))?$/;
const GROUP_RE = /^group:([a-z,]+)$/;
const CODE_RE = /^[0-9a-f]{32}$/;
const INVALID_INVITE = 'Приглашение не действует: в группе уже нет мест или ссылка устарела. Попросите прислать новую.';

/** "Open the app", plus "add a member" for those whose group has room. */
function menuMarkup(webAppUrl: string, group: Group | undefined) {
  const { inline_keyboard } = openAppMarkup(webAppUrl);
  if (group?.status !== 'approved' || !group.inviteCode) return { inline_keyboard };
  return { inline_keyboard: [...inline_keyboard, [{ text: '➕ Добавить участника', callback_data: 'invite' }]] };
}

export async function handleUpdate(update: Update, deps: BotDeps): Promise<void> {
  if (update.pre_checkout_query) {
    const { id, invoice_payload } = update.pre_checkout_query;
    const ok = SUPPORT_RE.test(invoice_payload) || GROUP_RE.test(invoice_payload);
    await deps.telegram('answerPreCheckoutQuery', {
      pre_checkout_query_id: id,
      ok,
      ...(!ok && { error_message: 'Счёт устарел' }),
    });
  } else if (update.callback_query) {
    await handleCallback(update.callback_query, deps);
  } else if (update.message?.chat.type === 'private') {
    await handleMessage(update.message, deps);
  }
}

async function handleMessage(message: Message, deps: BotDeps): Promise<void> {
  const { groups, telegram, webAppUrl, owners } = deps;
  const chatId = message.chat.id;
  const send = (text: string, reply_markup?: unknown, to = chatId) =>
    telegram('sendMessage', { chat_id: to, text, ...(reply_markup !== undefined && { reply_markup }) });
  const who = `${displayName(message.from ?? {})}, ID ${chatId}`;

  const payment = message.successful_payment;
  if (payment) {
    const stars = payment.total_amount;
    const charge = payment.telegram_payment_charge_id;
    const sections = GROUP_RE.exec(payment.invoice_payload)?.[1];
    if (sections !== undefined) {
      const me = { id: chatId, name: displayName(message.from ?? {}) };
      const id = await groups.createPaid(charge, me, stars, parseSections(sections.split(',')) ?? ALL_SECTIONS);
      if (id === null) return;
      await send('Готово, новая группа создана! Откройте её и пригласите участников.', openAppMarkup(webAppUrl, id));
      if (owners) await send(`⭐ Новая группа: ${stars} звёзд\n${who}`, undefined, owners[0].id);
      return;
    }

    const supported = Number(SUPPORT_RE.exec(payment.invoice_payload)?.[1]) || undefined;
    if (!(await groups.recordPayment(charge, chatId, stars, supported))) return;
    const mine = await groups.list(chatId);
    const total = (mine.find((g) => g.id === supported) ?? mine[0])?.stars ?? 0;
    const unlocked = total >= PLUS_STARS && total - stars < PLUS_STARS;
    await send(
      unlocked
        ? `Спасибо за поддержку! ❤️\nЛимиты вашего списка выросли: ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек.`
        : 'Спасибо за поддержку! ❤️',
    );
    if (owners) await send(`⭐ Поддержка: ${stars} звёзд\n${who}`, undefined, owners[0].id);
    return;
  }

  const [command, ...rest] = (message.text ?? '').trim().split(/\s+/);
  const args = rest.join(' ');

  // Bots that take payments must answer /paysupport.
  if (command === '/paysupport') {
    if (!args || !owners) {
      await send('Вопрос об оплате? Напишите его одним сообщением: /paysupport и текст вопроса.');
      return;
    }
    const passed = await send(`💬 Вопрос об оплате\n${who}\n\n${args.slice(0, 1000)}`, undefined, owners[0].id);
    await send(passed ? 'Передал автору.' : 'Не получилось передать. Попробуйте позже.');
    return;
  }

  if (command === '/start' && CODE_RE.test(args)) {
    const group = await groups.findByInvite(args);
    if (!group) {
      await send(INVALID_INVITE);
      return;
    }
    if (group.members.some((m) => m.id === chatId)) {
      await send('Вы уже в этом списке. Перешлите ссылку тому, кого хотите позвать.');
      return;
    }
    const people = group.members.map((m) => m.name).join(', ');
    await send(`Вас зовут вести общий список с оценками: ${sectionsText(group.sections).toLowerCase()}.\nУже в списке: ${people}.`, {
      inline_keyboard: [[{ text: 'Присоединиться', callback_data: `join:${args}` }]],
    });
    return;
  }

  await send('🎮🎬 Наш общий список игр и кино — оценки и статистика', menuMarkup(webAppUrl, (await groups.list(chatId))[0]));
}

async function handleCallback(query: NonNullable<Update['callback_query']>, deps: BotDeps): Promise<void> {
  const { groups, telegram, webAppUrl } = deps;
  const [kind, value = ''] = (query.data ?? '').split(':');
  const answer = (text?: string) =>
    telegram('answerCallbackQuery', { callback_query_id: query.id, ...(text && { text }) });
  /** Replaces the message, which also removes its buttons. */
  const edit = async (text: string, reply_markup?: unknown) => {
    if (query.message)
      await telegram('editMessageText', {
        chat_id: query.message.chat.id,
        message_id: query.message.message_id,
        text,
        ...(reply_markup !== undefined && { reply_markup }),
      });
  };

  if (kind === 'invite') {
    // Of several groups, the one opened last; the message names its members.
    const [group] = await groups.list(query.from.id);
    if (group?.status !== 'approved') {
      await answer('Сначала создайте список в приложении.');
    } else if (!group.inviteCode) {
      await answer(`В группе уже ${MAX_MEMBERS} человек, больше добавить нельзя.`);
    } else {
      const link = inviteLink(group.inviteCode);
      await answer();
      await telegram('sendMessage', {
        chat_id: query.from.id,
        text: `Приглашение в вашу группу (${group.members.length} из ${MAX_MEMBERS}: ${group.members.map((m) => m.name).join(', ')}):\n${link}\n\n⚠️ ${INVITE_NOTE}`,
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [[{ text: 'Отправить ссылку', url: shareUrl(link) }]] },
      });
    }
    return;
  }

  if (kind === 'join' && CODE_RE.test(value)) {
    const me = { id: query.from.id, name: displayName(query.from) };
    const invited = await groups.findByInvite(value);
    const result = await groups.join(value, me);
    await answer();
    if (result === 'ok') {
      await edit('Готово! Теперь у вас общий список.', menuMarkup(webAppUrl, (await groups.list(me.id))[0]));
      for (const member of invited?.members ?? [])
        await telegram('sendMessage', {
          chat_id: member.id,
          text: `🎉 ${me.name} теперь с вами в общем списке!`,
          reply_markup: openAppMarkup(webAppUrl, invited?.id),
        });
    } else if (result === 'already') {
      await edit('Вы уже в этом списке.', openAppMarkup(webAppUrl));
    } else {
      await edit(INVALID_INVITE);
    }
    return;
  }
  await answer();
}
