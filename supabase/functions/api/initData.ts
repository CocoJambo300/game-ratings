// Validates Telegram Mini App init data (Telegram.WebApp.initData) with the bot token,
// as described in https://core.telegram.org/bots/webapps (validating data):
//   secret_key = HMAC_SHA256(key = "WebAppData", data = bot_token)
//   hash       = hex(HMAC_SHA256(key = secret_key, data = data_check_string))
// data_check_string = "key=value" pairs of all fields except `hash`, sorted by key, joined by "\n".
// Uses only Web Crypto, so it runs in Deno (Edge Functions) and in Node (tests).

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

const encoder = new TextEncoder();

async function hmac(key: BufferSource, data: string): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data)));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function checkString(params: URLSearchParams, exclude: string[]): string {
  return [...params.entries()]
    .filter(([key]) => !exclude.includes(key))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/**
 * Returns the verified user, or null if the data is missing, forged or older
 * than `maxAgeSeconds`.
 */
export async function verifyInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds: number,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<TelegramUser | null> {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  const secretKey = await hmac(encoder.encode('WebAppData'), botToken);
  // The documented check string excludes only `hash`. Newer clients also send an
  // Ed25519 `signature` field; accepting a check string without it as well keeps
  // this robust. Both variants are still authenticated by the bot token.
  let valid = false;
  for (const exclude of [['hash'], ['hash', 'signature']]) {
    const expected = toHex(await hmac(secretKey, checkString(params, exclude)));
    if (safeEqual(expected, hash.toLowerCase())) {
      valid = true;
      break;
    }
  }
  if (!valid) return null;

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || nowSeconds - authDate > maxAgeSeconds) return null;

  try {
    const user = JSON.parse(params.get('user') ?? 'null') as TelegramUser | null;
    return user && Number.isSafeInteger(user.id) ? user : null;
  } catch {
    return null;
  }
}
