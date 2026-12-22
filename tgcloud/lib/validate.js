// lib/validate.js — parses and validates untrusted endpoint input.
// Pure module (no SDK imports): unit-tested locally. Mirrors src/domain/validate.ts.

export const LIMITS = {
  title: 200,
  platform: 40,
  comment: 2000,
  url: 2000,
  fileId: 512,
  maxHours: 10000,
};

export const STATUSES = ['completed', 'playing', 'planned', 'dropped'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isHttpUrl(s) {
  return /^https?:\/\/[^\s]+$/i.test(s);
}

/** Trimmed string, or null for missing/empty. Non-strings become null too. */
function optString(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

/** Positive integer id, or null. */
export function parseId(v) {
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

/**
 * Validates a game payload. Returns { value, errors }: `value` holds the
 * normalized fields as stored in the DB (camelCase, matching schema.js).
 */
export function parseGameInput(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const errors = {};

  const title = optString(g.title) ?? '';
  if (!title) errors.title = 'Введите название';
  else if (title.length > LIMITS.title) errors.title = `Название не длиннее ${LIMITS.title} символов`;

  const platform = optString(g.platform) ?? '';
  if (!platform) errors.platform = 'Выберите платформу';
  else if (platform.length > LIMITS.platform) errors.platform = `Платформа не длиннее ${LIMITS.platform} символов`;

  const finishedAt = optString(g.finishedAt);
  if (finishedAt !== null && !isValidDate(finishedAt)) errors.finishedAt = 'Неверная дата прохождения';

  const status = g.status;
  if (!STATUSES.includes(status)) errors.status = 'Неверный статус';

  let hours = null;
  if (g.hours !== null && g.hours !== undefined) {
    if (typeof g.hours !== 'number' || !Number.isFinite(g.hours) || g.hours < 0 || g.hours > LIMITS.maxHours) {
      errors.hours = `Часы — от 0 до ${LIMITS.maxHours}`;
    } else {
      hours = Math.round(g.hours * 10) / 10;
    }
  }

  const coverUrl = optString(g.coverUrl);
  if (coverUrl !== null && (coverUrl.length > LIMITS.url || !isHttpUrl(coverUrl)))
    errors.coverUrl = 'Ссылка на обложку должна начинаться с https://';

  const coverFileId = optString(g.coverFileId);
  const coverThumbFileId = optString(g.coverThumbFileId);
  if ((coverFileId && coverFileId.length > LIMITS.fileId) || (coverThumbFileId && coverThumbFileId.length > LIMITS.fileId))
    errors.coverFileId = 'Неверный идентификатор обложки';
  if (coverUrl !== null && coverFileId !== null) errors.coverUrl = 'Укажите либо ссылку, либо загруженную картинку';

  return {
    value: {
      title,
      platform,
      finishedAt,
      status,
      hours,
      coverUrl,
      coverFileId,
      coverThumbFileId: coverFileId === null ? null : coverThumbFileId,
    },
    errors,
  };
}

/** Validates { score, comment }. Score: integer 1–10 or null. */
export function parseRatingInput(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const errors = {};

  let score = null;
  if (r.score !== null && r.score !== undefined) {
    if (!Number.isInteger(r.score) || r.score < 1 || r.score > 10) errors.score = 'Оценка — целое число от 1 до 10';
    else score = r.score;
  }

  const comment = optString(r.comment);
  if (comment !== null && comment.length > LIMITS.comment)
    errors.comment = `Комментарий не длиннее ${LIMITS.comment} символов`;

  return { value: { score, comment }, errors };
}
