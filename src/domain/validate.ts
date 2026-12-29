import { GAME_STATUSES, type GameInput, type RatingInput } from './types';

// The same limits are enforced on the server (tgcloud/lib/validate.js).
export const LIMITS = {
  title: 200,
  platform: 40,
  comment: 2000,
  url: 2000,
  maxHours: 10000,
  /** Same numbers as in the checks of games.seasons and episode_ratings. */
  seasons: 50,
  episodes: 300,
} as const;

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Trims strings and turns empty optional values into null. */
export function normalizeGameInput(input: GameInput): GameInput {
  const opt = (s: string | null) => {
    const t = s?.trim() ?? '';
    return t === '' ? null : t;
  };
  return {
    ...input,
    title: input.title.trim(),
    platform: input.platform.trim(),
    finishedAt: opt(input.finishedAt),
    coverUrl: opt(input.coverUrl),
    coverFileId: opt(input.coverFileId),
    coverThumbFileId: opt(input.coverThumbFileId),
  };
}

export function validateGameInput(input: GameInput): FieldErrors<GameInput> {
  const e: FieldErrors<GameInput> = {};
  if (!input.title) e.title = 'Введите название';
  else if (input.title.length > LIMITS.title) e.title = `Не длиннее ${LIMITS.title} символов`;

  if (!input.platform && input.kind === 'game') e.platform = 'Выберите платформу';
  else if (input.platform.length > LIMITS.platform)
    e.platform = `Не длиннее ${LIMITS.platform} символов`;

  if (input.finishedAt !== null && !isValidDate(input.finishedAt))
    e.finishedAt = 'Неверная дата';

  if (!GAME_STATUSES.includes(input.status)) e.status = 'Выберите статус';

  if (input.hours !== null && (!Number.isFinite(input.hours) || input.hours < 0 || input.hours > LIMITS.maxHours))
    e.hours = `От 0 до ${LIMITS.maxHours}`;

  if (input.coverUrl !== null && (input.coverUrl.length > LIMITS.url || !isHttpUrl(input.coverUrl)))
    e.coverUrl = 'Нужна ссылка вида https://…';

  return e;
}

export function normalizeRatingInput(input: RatingInput): RatingInput {
  const comment = input.comment?.trim() ?? '';
  return { score: input.score, comment: comment === '' ? null : comment };
}

export function validateRatingInput(input: RatingInput): FieldErrors<RatingInput> {
  const e: FieldErrors<RatingInput> = {};
  if (input.score !== null && (!Number.isInteger(input.score) || input.score < 1 || input.score > 10))
    e.score = 'Оценка — целое число от 1 до 10';
  if (input.comment !== null && input.comment.length > LIMITS.comment)
    e.comment = `Не длиннее ${LIMITS.comment} символов`;
  return e;
}

export function hasErrors(e: object): boolean {
  return Object.keys(e).length > 0;
}
