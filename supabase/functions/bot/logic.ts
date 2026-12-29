// What the bot answers. Pure of HTTP, so it is unit-tested with fakes.

import {
  ALL_SECTIONS,
  displayName,
  INVITE_NOTE,
  MAX_FREE_GROUPS,
  inviteLink,
  MAX_MEMBERS,
  parseSections,
  PLUS_LIMITS,
  PLUS_STARS,
  sectionsText,
  shareUrl,
  SUPPORT_STARS,
  type Group,
  type Groups,
} from '../_shared/groups.ts';
import { openAppMarkup, type Telegram } from '../_shared/telegram.ts';
import type { Member } from '../api/members.ts';

export interface BotDeps {
  groups: Groups;
  telegram: Telegram;
  webAppUrl: string;
  /** Price of the next own group (NEW_GROUP_STARS). */
  newGroupStars: number;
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
  refunded_payment?: { total_amount: number; telegram_payment_charge_id: string };
}
export interface Update {
  message?: Message;
  callback_query?: { id: string; from: User; data?: string; message?: Message };
  pre_checkout_query?: { id: string; from: User; currency: string; total_amount: number; invoice_payload: string };
}

/** Invoices of api/access.ts: support of a group ("support" in older ones) and one more group with its sections. */
const SUPPORT_RE = /^support(?::(\d+))?$/;
const GROUP_RE = /^group:([a-z,]+)$/;
const CODE_RE = /^[0-9a-f]{32}$/;
const INVALID_INVITE = 'Приглашение не действует: в группе уже нет мест или ссылка устарела. Попросите прислать новую.';

/** "Open the app", "add a member" for those whose group has room, "create a group". */
function menuMarkup(webAppUrl: string, group: Group | undefined) {
  const { inline_keyboard } = openAppMarkup(webAppUrl);
  const canInvite = group?.status === 'approved' && group.inviteCode;
  return {
    inline_keyboard: [
      ...inline_keyboard,
      ...(canInvite ? [[{ text: '➕ Добавить участника', callback_data: 'invite' }]] : []),
      [{ text: '👥 Создать группу', callback_data: 'new' }],
    ],
  };
}

/** The invitation to forward, with the name and the members, so that it is clear which group it is for. */
function invitation(group: Group, code: string) {
  const link = inviteLink(code);
  const names = group.members.map((m) => m.name).join(', ');
  return {
    text: `Приглашение в группу «${group.name}» (${group.members.length} из ${MAX_MEMBERS}: ${names}):\n${link}\n\n⚠️ ${INVITE_NOTE}`,
    share: [{ text: 'Отправить ссылку', url: shareUrl(link) }],
  };
}

/** Same terms as in src/components/Terms.tsx. */
const TERMS = `Условия покупок

Звёздами Telegram можно поддержать автора или создать ещё одну группу. Платёж разовый: подписки и автоматических списаний нет.

Когда группа наберёт ${PLUS_STARS} звёзд, её лимиты вырастут до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек. У новой платной группы они такие сразу.

Лимиты принадлежат группе, а не человеку, и действуют, пока работает приложение. Если удалить группу, они пропадут вместе с ней. После возврата звёзд лимиты снова станут обычными, записи останутся.

Вопрос об оплате или возврате: /paysupport и текст вопроса.`;

/** Invoices do not expire by themselves: the last moment to refuse one that no longer makes sense. */
async function isPayable(query: NonNullable<Update['pre_checkout_query']>, deps: BotDeps): Promise<boolean> {
  const { currency, total_amount, invoice_payload } = query;
  if (currency !== 'XTR') return false;
  const sections = GROUP_RE.exec(invoice_payload)?.[1];
  if (sections !== undefined)
    return deps.newGroupStars > 0 && total_amount === deps.newGroupStars && parseSections(sections.split(',')) !== null;
  const support = SUPPORT_RE.exec(invoice_payload);
  if (!support || !SUPPORT_STARS.includes(total_amount)) return false;
  const mine = (await deps.groups.list(query.from.id)).filter((g) => g.status === 'approved');
  return support[1] === undefined ? mine.length > 0 : mine.some((g) => g.id === Number(support[1]));
}

const SECTION_CHOICES = [ALL_SECTIONS, ...ALL_SECTIONS.map((s) => [s])];

export async function handleUpdate(update: Update, deps: BotDeps): Promise<void> {
  if (update.pre_checkout_query) {
    const { id } = update.pre_checkout_query;
    const ok = await isPayable(update.pre_checkout_query, deps);
    await deps.telegram('answerPreCheckoutQuery', {
      pre_checkout_query_id: id,
      ok,
      ...(!ok && { error_message: 'Счёт устарел. Закройте его и создайте новый в приложении.' }),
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

  const refunded = message.refunded_payment;
  if (refunded) {
    if (!(await groups.refund(refunded.telegram_payment_charge_id))) return;
    await send('Звёзды возвращены. Лимиты, которые они давали, больше не действуют, записи остались.');
    if (owners) await send(`↩️ Возврат: ${refunded.total_amount} звёзд\n${who}`, undefined, owners[0].id);
    return;
  }

  const [command, ...rest] = (message.text ?? '').trim().split(/\s+/);
  const args = rest.join(' ');

  // Bots that take payments must answer /terms and /paysupport.
  if (command === '/terms') {
    await send(TERMS);
    return;
  }
  if (command === '/paysupport') {
    if (!args || !owners) {
      await send('Вопрос об оплате? Напишите его одним сообщением: /paysupport и текст вопроса.');
      return;
    }
    if (!(await groups.useQuota(chatId, 'question'))) {
      await send('Сегодня вы уже отправили несколько вопросов. Автор их получил, новый можно задать завтра.');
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
    await send(`Вас зовут в группу «${group.name}» вести общий список с оценками: ${sectionsText(group.sections).toLowerCase()}.\nУже в группе: ${people}.`, {
      inline_keyboard: [[{ text: 'Присоединиться', callback_data: `join:${args}` }]],
    });
    return;
  }

  await send('🎮🎬 Наш общий список игр и кино — оценки и статистика', menuMarkup(webAppUrl, (await groups.list(chatId))[0]));
}

async function handleCallback(query: NonNullable<Update['callback_query']>, deps: BotDeps): Promise<void> {
  const { groups, telegram, webAppUrl, newGroupStars } = deps;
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
        link_preview_options: { is_disabled: true },
        ...(reply_markup !== undefined && { reply_markup }),
      });
  };

  if (kind === 'invite') {
    // Of several groups, the one opened last; the message names it.
    const [group] = await groups.list(query.from.id);
    if (group?.status !== 'approved') {
      await answer('Сначала создайте группу.');
    } else if (!group.inviteCode) {
      await answer(`В группе уже ${MAX_MEMBERS} человек, больше добавить нельзя.`);
    } else {
      const { text, share } = invitation(group, group.inviteCode);
      await answer();
      await telegram('sendMessage', {
        chat_id: query.from.id,
        text,
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [share] },
      });
    }
    return;
  }

  if (kind === 'new') {
    const me = { id: query.from.id, name: displayName(query.from) };
    const own = await groups.countStarted(me.id);
    if (own > 0 && newGroupStars > 0) {
      await answer(`Ещё одна группа стоит ${newGroupStars} ⭐. Создать её можно в приложении.`);
      return;
    }
    const max = newGroupStars > 0 ? 1 : MAX_FREE_GROUPS;
    const tooMany = `Своих групп может быть не больше ${MAX_FREE_GROUPS}.`;
    if (own >= max) {
      await answer(tooMany);
      return;
    }

    const sections = parseSections(value.split(','));
    if (!sections) {
      await answer();
      await telegram('sendMessage', {
        chat_id: me.id,
        text: 'Новая группа: отдельный список со своими участниками. Что будете вести? Это можно поменять потом.',
        reply_markup: {
          inline_keyboard: SECTION_CHOICES.map((s) => [{ text: sectionsText(s), callback_data: `new:${s.join(',')}` }]),
        },
      });
      return;
    }
    if (!(await groups.useQuota(me.id, 'group'))) {
      await answer('Слишком много новых групп за день. Попробуйте завтра.');
      return;
    }
    const id = await groups.create(me, sections, max);
    const group = id === null ? undefined : (await groups.list(me.id)).find((g) => g.id === id);
    if (!group?.inviteCode) {
      await answer(tooMany);
      return;
    }
    await answer();
    const { text, share } = invitation(group, group.inviteCode);
    await edit(`🎉 Группа создана! Список откроется, когда вступит первый участник.\n\n${text}`, {
      inline_keyboard: [share, ...openAppMarkup(webAppUrl, group.id).inline_keyboard],
    });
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
          text: `🎉 ${me.name} теперь с вами в группе «${invited?.name}»!`,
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
