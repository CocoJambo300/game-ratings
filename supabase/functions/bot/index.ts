// Telegram webhook for @ratings_GE_bot: opens the app, accepts
// invitations and Stars payments (see logic.ts).
//
// Telegram signs each webhook call with the secret_token given to setWebhook
// (header X-Telegram-Bot-Api-Secret-Token). CI sets it to sha256(bot token),
// so no extra secret is needed and only Telegram can call this function.

import { createDb } from '../_shared/db.ts';
import { createGroups, NEW_GROUP_STARS } from '../_shared/groups.ts';
import { createTelegram } from '../_shared/telegram.ts';
import { parseAllowedUsers } from '../api/members.ts';
import { handleUpdate } from './logic.ts';

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const WEBAPP_URL = Deno.env.get('WEBAPP_URL') ?? '';

const deps = {
  groups: createGroups(createDb()),
  telegram: createTelegram(BOT_TOKEN),
  webAppUrl: WEBAPP_URL,
  newGroupStars: NEW_GROUP_STARS,
  owners: parseAllowedUsers(Deno.env.get('ALLOWED_USERS')),
};

async function expectedSecret(): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(BOT_TOKEN));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !BOT_TOKEN || !WEBAPP_URL) return new Response('ok');
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (await expectedSecret())) {
    return new Response('forbidden', { status: 403 });
  }
  const update = await req.json().catch(() => null);
  try {
    if (update) await handleUpdate(update, deps);
  } catch (e) {
    console.error(e);
    // Payments and refunds must not be lost: let Telegram deliver them again (they are counted once).
    if (update?.message?.successful_payment || update?.message?.refunded_payment) return new Response('retry', { status: 500 });
  }
  // Otherwise 200, or Telegram keeps retrying the same update.
  return new Response('ok');
});
