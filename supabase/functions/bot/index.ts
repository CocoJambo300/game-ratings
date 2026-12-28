// Telegram webhook for @ratings_GE_bot: answers any message with a big
// "open the app" button under the bot's reply.
//
// Telegram signs each webhook call with the secret_token given to setWebhook
// (header X-Telegram-Bot-Api-Secret-Token). CI sets it to sha256(bot token),
// so no extra secret is needed and only Telegram can call this function.

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const WEBAPP_URL = Deno.env.get('WEBAPP_URL') ?? '';

async function expectedSecret(): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(BOT_TOKEN));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function callApi(method: string, body: unknown): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(method, res.status, await res.text());
}

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !BOT_TOKEN || !WEBAPP_URL) return new Response('ok');
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (await expectedSecret())) {
    return new Response('forbidden', { status: 403 });
  }

  const update = await req.json().catch(() => null);
  const message = update?.message;
  if (message?.chat?.type === 'private') {
    await callApi('sendMessage', {
      chat_id: message.chat.id,
      text: '🎮🎬 Наш общий список игр, фильмов и сериалов — оценки, комментарии и статистика.',
      reply_markup: {
        inline_keyboard: [[{ text: 'Открыть приложение', web_app: { url: WEBAPP_URL } }]],
      },
    });
  }
  // Always 200: otherwise Telegram keeps retrying the same update.
  return new Response('ok');
});
