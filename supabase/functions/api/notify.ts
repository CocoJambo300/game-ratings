// Bot notifications about the partner's changes. Texts are built here (pure,
// unit-tested); sending is best-effort and must never fail the user's action.

import type { GameRow } from './repo.ts';

const STATUS_LABELS: Record<string, string> = {
  completed: 'Пройдено',
  playing: 'Проходим',
  planned: 'Собираемся пройти',
  dropped: 'Брошено',
};
const CINEMA_STATUS_LABELS: Record<string, string> = {
  completed: 'Посмотрели',
  playing: 'Смотрим',
  planned: 'Собираемся посмотреть',
  dropped: 'Брошено',
};
const KIND_TEXT: Record<string, { icon: string; added: string; deleted: (title: string) => string }> = {
  game: { icon: '🎮', added: 'новая игра в списке', deleted: (t) => `игра «${t}» удалена из списка` },
  movie: { icon: '🎬', added: 'новый фильм в списке', deleted: (t) => `фильм «${t}» удалён из списка` },
  series: { icon: '📺', added: 'новый сериал в списке', deleted: (t) => `сериал «${t}» удалён из списка` },
};
const COMMENT_MAX = 500;

export type Notify = (chatId: number, text: string) => void;

export interface RatingValue {
  score: number | null;
  comment: string | null;
}

const NO_RATING: RatingValue = { score: null, comment: null };
type GameInfo = Pick<GameRow, 'kind' | 'title' | 'platform' | 'status'>;

const statusLabel = (kind: string, status: string) =>
  (kind === 'game' ? STATUS_LABELS : CINEMA_STATUS_LABELS)[status] ?? status;
const kindText = (kind: string) => KIND_TEXT[kind] ?? KIND_TEXT.game;

function commentLine(comment: string): string {
  const chars = [...comment];
  return `💬 ${chars.length > COMMENT_MAX ? `${chars.slice(0, COMMENT_MAX).join('')}…` : comment}`;
}

export function gameAddedText(author: string, game: GameInfo, rating: RatingValue | null): string {
  const { icon, added } = kindText(game.kind);
  const details = [`«${game.title}»`, game.platform, statusLabel(game.kind, game.status)].filter(Boolean).join(' · ');
  const lines = [`${icon} ${author}: ${added}`, details];
  if (rating?.score != null) lines.push(`⭐ Оценка: ${rating.score}/10`);
  if (rating?.comment) lines.push(commentLine(rating.comment));
  return lines.join('\n');
}

/** Returns null when nothing worth a message has changed (small edits are silent). */
export function gameUpdatedText(author: string, before: GameInfo, after: GameInfo): string | null {
  if (before.status === after.status) return null;
  return `🔄 ${author}: «${after.title}»\nСтатус: ${statusLabel(before.kind, before.status)} → ${statusLabel(after.kind, after.status)}`;
}

export function gameDeletedText(author: string, game: Pick<GameRow, 'kind' | 'title'>): string {
  return `🗑 ${author}: ${kindText(game.kind).deleted(game.title)}`;
}

/** Returns null when neither the score nor the comment has changed. */
export function ratingText(author: string, title: string, before: RatingValue | undefined, after: RatingValue): string | null {
  const old = before ?? NO_RATING;
  const lines: string[] = [];
  if (after.score !== old.score) {
    if (after.score === null) lines.push('Оценка убрана');
    else lines.push(`⭐ Оценка: ${after.score}/10${old.score === null ? '' : ` (было ${old.score})`}`);
  }
  if (after.comment !== old.comment) lines.push(after.comment ? commentLine(after.comment) : 'Комментарий убран');
  return lines.length ? [`${author}: «${title}»`, ...lines].join('\n') : null;
}

export function reactionText(author: string, title: string, reaction: string, comment: string | null): string {
  const head = `${reaction} ${author}: реакция на ${comment ? 'комментарий' : 'оценку'} к «${title}»`;
  return comment ? `${head}\n${commentLine(comment)}` : head;
}

export async function sendNotification(botToken: string, webAppUrl: string, chatId: number, text: string): Promise<void> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...(webAppUrl && {
          reply_markup: { inline_keyboard: [[{ text: 'Открыть приложение', web_app: { url: webAppUrl } }]] },
        }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // 403: the member has never started the bot or has blocked it.
    if (!res.ok) console.warn('notification failed', res.status);
  } catch (e) {
    // The error text may contain the URL with the bot token: log only its name.
    console.warn('notification failed', e instanceof Error ? e.name : 'unknown');
  }
}
