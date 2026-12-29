// Parses and validates untrusted input. Mirrors src/domain/validate.ts (client side).

export const LIMITS = {
  title: 200,
  platform: 40,
  comment: 2000,
  url: 2000,
  maxHours: 10000,
  /** Same numbers as in the checks of games.seasons and episode_ratings. */
  seasons: 50,
  episodes: 300,
  /** The app sends 480 px, a few dozen kilobytes. Same number as the limit of the bucket. */
  coverBytes: 300 * 1024,
} as const;

export const STATUSES = ['completed', 'playing', 'planned', 'dropped'] as const;
export type GameStatus = (typeof STATUSES)[number];

export const KINDS = ['game', 'movie', 'series'] as const;
export type ItemKind = (typeof KINDS)[number];

/** Same set as REACTIONS in src/domain/types.ts. */
export const REACTIONS: readonly string[] = ['❤️', '👍', '😂', '😮', '😢', '🔥', '👎'];

export const COVER_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Storage object name of an uploaded cover: "<uuid>.<ext>". */
export const COVER_PATH_RE = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

export type Errors = Record<string, string>;

export interface GameValue {
  kind: ItemKind;
  title: string;
  platform: string;
  finishedAt: string | null;
  status: GameStatus;
  hours: number | null;
  coverUrl: string | null;
  coverFileId: string | null;
}

export interface RatingValue {
  score: number | null;
  comment: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function optString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

function asObject(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function parseId(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null;
}

export function isIntIn(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

/** Number of episodes in each season, or null if it makes no sense. */
export function parseSeasons(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length > LIMITS.seasons) return null;
  return raw.every((n) => isIntIn(n, 1, LIMITS.episodes)) ? raw : null;
}

/** `defaultKind` is used when the client does not send a kind (an app version opened before «Кино»). */
export function parseGameInput(raw: unknown, defaultKind: ItemKind = 'game'): { value: GameValue; errors: Errors } {
  const g = asObject(raw);
  const errors: Errors = {};

  const kind = (g.kind ?? defaultKind) as ItemKind;
  if (!KINDS.includes(kind)) errors.kind = 'Неверный тип записи';

  const title = optString(g.title) ?? '';
  if (!title) errors.title = 'Введите название';
  else if (title.length > LIMITS.title) errors.title = `Название не длиннее ${LIMITS.title} символов`;

  const platform = optString(g.platform) ?? '';
  if (!platform && kind === 'game') errors.platform = 'Выберите платформу';
  else if (platform.length > LIMITS.platform) errors.platform = `${kind === 'game' ? 'Платформа' : 'Место просмотра'} не длиннее ${LIMITS.platform} символов`;

  const finishedAt = optString(g.finishedAt);
  if (finishedAt !== null && !isValidDate(finishedAt)) errors.finishedAt = 'Неверная дата';

  const status = g.status as GameStatus;
  if (!STATUSES.includes(status)) errors.status = 'Неверный статус';

  let hours: number | null = null;
  if (g.hours !== null && g.hours !== undefined) {
    if (typeof g.hours !== 'number' || !Number.isFinite(g.hours) || g.hours < 0 || g.hours > LIMITS.maxHours) {
      errors.hours = `Часы — от 0 до ${LIMITS.maxHours}`;
    } else {
      hours = Math.round(g.hours * 10) / 10;
    }
  }

  const coverUrl = optString(g.coverUrl);
  if (coverUrl !== null && (coverUrl.length > LIMITS.url || !/^https?:\/\/\S+$/i.test(coverUrl)))
    errors.coverUrl = 'Ссылка на обложку должна начинаться с https://';

  const coverFileId = optString(g.coverFileId);
  if (coverFileId !== null && !COVER_PATH_RE.test(coverFileId)) errors.coverFileId = 'Неверный идентификатор обложки';
  if (coverUrl !== null && coverFileId !== null) errors.coverUrl = 'Укажите либо ссылку, либо загруженную картинку';

  return { value: { kind, title, platform, finishedAt, status, hours, coverUrl, coverFileId }, errors };
}

export function parseRatingInput(raw: unknown): { value: RatingValue; errors: Errors } {
  const r = asObject(raw);
  const errors: Errors = {};

  let score: number | null = null;
  if (r.score !== null && r.score !== undefined) {
    if (typeof r.score !== 'number' || !Number.isInteger(r.score) || r.score < 1 || r.score > 10)
      errors.score = 'Оценка — целое число от 1 до 10';
    else score = r.score;
  }

  const comment = optString(r.comment);
  if (comment !== null && comment.length > LIMITS.comment)
    errors.comment = `Комментарий не длиннее ${LIMITS.comment} символов`;

  return { value: { score, comment }, errors };
}
