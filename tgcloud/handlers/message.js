// handlers/message.js — replies to private messages. The app itself is the Mini
// App; the bot only tells people their Telegram id (needed for lib/config.js).

import { api } from 'sdk';
import { MEMBERS } from '../lib/config.js';

export default async function (message) {
  if (!message.chat || message.chat.type !== 'private' || !message.from) return;

  const id = message.from.id;
  const member = MEMBERS.find((m) => m.id === id);
  const text = member
    ? `Привет, ${member.name}! Открой список игр кнопкой меню.\n\nТвой Telegram ID: ${id}`
    : `Это личный бот для двоих.\n\nТвой Telegram ID: ${id}`;

  await api.sendMessage({ chat_id: message.chat.id, text });
}
