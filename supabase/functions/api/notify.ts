// Bot notifications about the partner's changes. Texts are built here (pure,
// unit-tested); sending is best-effort and must never fail the user's action.

import type { GameRow } from './repo.ts';

const STATUS_LABELS: Record<string, string> = {
  completed: 'Пройдено',
  playing: 'Проходим',
  planned: 'Собираемся пройти',
  dropped: 'Брошено',
};
const COMMENT_MAX = 500;

export type Notify = (chatId: number, text: string) => void;

export interface RatingValue {
  score: number | null;
  comment: string | null;
}

const NO_RATING: RatingValue = { score: null, comment: null };
type GameInfo = Pick<GameRow, 'title' | 'platform' | 'status'>;

const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;

function commentLine(comment: string): string {
  const chars = [...comment];
  return `💬 ${chars.length > COMMENT_MAX ? `${chars.slice(0, COMMENT_MAX).join('')}…` : comment}`;
}

export function gameAddedText(author: string, game: GameInfo, rating: RatingValue | null): string {
  const lines = [`🎮 ${author}: новая игра в списке`, `«${game.title}» · ${game.platform} · ${statusLabel(game.status)}`];
  if (rating?.score != null) lines.push(`⭐ Оценка: ${rating.score}/10`);
  if (rating?.comment) lines.push(commentLine(rating.comment));
  return lines.join('\n');
}

/** Returns null when nothing worth a message has changed (small edits are silent). */
export function gameUpdatedText(author: string, before: GameInfo, after: GameInfo): string | null {
  if (before.status === after.status) return null;
  return `🔄 ${author}: «${after.title}»\nСтатус: ${statusLabel(before.status)} → ${statusLabel(after.status)}`;
}

export function gameDeletedText(author: string, title: string): string {
  return `🗑 ${author}: игра «${title}» удалена из списка`;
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

export async function sendNotification(botToken: string, webAppUrl: string, chatId: number, text: string): Promise<void> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...(webAppUrl && {
          reply_markup: { inline_keyboard: [[{ text: '🎮 Открыть игры', web_app: { url: webAppUrl } }]] },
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
