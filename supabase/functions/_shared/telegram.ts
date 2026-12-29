export type Telegram = (method: string, body: Record<string, unknown>) => Promise<unknown>;

/** Bot API client. Never throws: returns null on failure and logs it without the token. */
export function createTelegram(botToken: string): Telegram {
  return async (method, body) => {
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json().catch(() => null);
      // 403: the person has never started the bot or has blocked it.
      if (!res.ok || !data?.ok) {
        console.warn('telegram', method, res.status, data?.description ?? '');
        return null;
      }
      return data.result;
    } catch (e) {
      // The error text may contain the URL with the bot token: log only its name.
      console.warn('telegram', method, e instanceof Error ? e.name : 'unknown');
      return null;
    }
  };
}

/** With `groupId` the app opens that group, otherwise the one opened last. */
export function openAppMarkup(webAppUrl: string, groupId?: number) {
  const url = groupId === undefined ? webAppUrl : `${webAppUrl}?group=${groupId}`;
  return { inline_keyboard: [[{ text: 'Открыть приложение', web_app: { url } }]] };
}
