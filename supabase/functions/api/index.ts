// Edge Function `api` — the whole backend of the Mini App.
//
// POST <SUPABASE_URL>/functions/v1/api
//   headers: X-Telegram-Init-Data: <Telegram.WebApp.initData>
//   body:    { "action": "listGames", "input": { ... } }
// → 200 { ok: true, result } | 4xx/5xx { ok: false, error: { code, message } }
//
// Secrets (supabase secrets set …): TELEGRAM_BOT_TOKEN, ALLOWED_USERS ("id:Имя,id:Имя").
// WEBAPP_URL (set by CI) is the button under the bot's notifications.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.

import { createDb } from '../_shared/db.ts';
import { createGroups, limitsOf, NEW_GROUP_STARS } from '../_shared/groups.ts';
import { createTelegram, openAppMarkup } from '../_shared/telegram.ts';
import { dispatch } from './access.ts';
import { ApiError } from './errors.ts';
import { verifyInitData } from './initData.ts';
import { parseAllowedUsers } from './members.ts';
import { createSupabaseRepo, removeGroupCovers } from './supabaseRepo.ts';

// Provided by the Supabase runtime: keeps background work alive after the response.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

/** Init data stays valid for a week: the app may stay open for a long time. */
const INIT_DATA_MAX_AGE = 7 * 24 * 60 * 60;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-telegram-init-data',
  'Access-Control-Max-Age': '86400',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function errorResponse(e: ApiError): Response {
  return json(e.status, { ok: false, error: { code: e.code, message: e.message } });
}

const db = createDb();
const groups = createGroups(db);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  // Keep-alive for the scheduled GitHub workflow: touches the database so the
  // free project is never paused for inactivity. Returns no data.
  if (req.method === 'GET') {
    try {
      await groups.ping();
      return json(200, { ok: true });
    } catch (e) {
      console.error(e);
      return errorResponse(new ApiError('INTERNAL', 'База недоступна'));
    }
  }
  if (req.method !== 'POST') return errorResponse(new ApiError('BAD_REQUEST', 'Только POST'));

  try {
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) throw new ApiError('NOT_CONFIGURED', 'Сервер не настроен: нет TELEGRAM_BOT_TOKEN');

    const user = await verifyInitData(req.headers.get('x-telegram-init-data') ?? '', botToken, INIT_DATA_MAX_AGE);
    if (!user) throw new ApiError('UNAUTHORIZED', 'Откройте приложение заново из Telegram');

    let body: { action?: unknown; input?: unknown };
    try {
      body = await req.json();
    } catch {
      throw new ApiError('BAD_REQUEST', 'Неверный запрос');
    }
    if (typeof body.action !== 'string') throw new ApiError('BAD_REQUEST', 'Не указано действие');
    const input =
      body.input && typeof body.input === 'object' && !Array.isArray(body.input)
        ? (body.input as Record<string, unknown>)
        : {};

    const telegram = createTelegram(botToken);
    const webAppUrl = Deno.env.get('WEBAPP_URL') ?? '';
    const result = await dispatch(body.action, input, user, {
      groups,
      repoFor: (group) => createSupabaseRepo(db, group, limitsOf(group)),
      owners: parseAllowedUsers(Deno.env.get('ALLOWED_USERS')),
      telegram,
      newGroupStars: NEW_GROUP_STARS,
      notify: (chatId, text, groupId) =>
        EdgeRuntime.waitUntil(
          telegram('sendMessage', {
            chat_id: chatId,
            text,
            ...(webAppUrl && { reply_markup: openAppMarkup(webAppUrl, groupId) }),
          }),
        ),
      removeCovers: (groupId) => removeGroupCovers(db, groupId),
    });
    return json(200, { ok: true, result });
  } catch (e) {
    if (e instanceof ApiError) return errorResponse(e);
    console.error(e);
    return errorResponse(new ApiError('INTERNAL', 'Ошибка сервера. Попробуйте ещё раз.'));
  }
});
