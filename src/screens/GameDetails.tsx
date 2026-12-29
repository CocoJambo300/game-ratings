import { useEffect, useState } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { Cover } from '../components/Cover';
import { EmptyState, FieldError, Section } from '../components/common';
import { Screen } from '../components/Screen';
import { ScoreBadge, ScoreInput } from '../components/Score';
import { errorMessage } from '../data/errors';
import { formatDate, formatHours, hoursToField, parseHours } from '../domain/format';
import { averageScore, ratingOf } from '../domain/ratings';
import { KIND_LABELS, sectionOf, statusLabel } from '../domain/sections';
import { REACTIONS, type Game, type Reaction } from '../domain/types';
import { LIMITS, normalizeRatingInput, validateGameInput } from '../domain/validate';
import { alertDialog, confirmDialog, haptic } from '../telegram/webapp';

const timestampFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : timestampFormatter.format(d);
}

export function GameDetails({ id }: { id: number }) {
  const { games } = useStore();
  const { back } = useRouter();
  const game = games.find((g) => g.id === id);

  if (!game) {
    return (
      <Screen onBack={back}>
        <EmptyState icon="🗑️" title="Запись не найдена">
          Возможно, её уже удалили.
        </EmptyState>
      </Screen>
    );
  }
  return <GameDetailsView game={game} />;
}

function GameDetailsView({ game }: { game: Game }) {
  const { setMyRating, setReaction, updateGame, deleteGame } = useStore();
  const session = useSession();
  const { back, push } = useRouter();

  const mine = ratingOf(game, session.me.id);
  const theirs = ratingOf(game, session.partner.id);

  // Editor for my own rating; partner's rating is read-only.
  const [score, setScore] = useState<number | null>(mine?.score ?? null);
  const [comment, setComment] = useState(mine?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the editor when the saved rating changes (after save, or another device).
  useEffect(() => {
    setScore(mine?.score ?? null);
    setComment(mine?.comment ?? '');
  }, [mine?.score, mine?.comment]);

  // Hours are shared by both of us and make sense only for a game we have started.
  const hasHours = game.kind === 'game' && game.status !== 'planned';
  const [hours, setHours] = useState(() => hoursToField(game.hours));
  const [hoursError, setHoursError] = useState<string | undefined>();
  useEffect(() => setHours(hoursToField(game.hours)), [game.hours]);
  const hoursDraft = parseHours(hours);
  const hoursDirty = hasHours && hoursDraft !== game.hours;

  const saved = normalizeRatingInput({ score: mine?.score ?? null, comment: mine?.comment ?? null });
  const draft = normalizeRatingInput({ score, comment });
  const ratingDirty = draft.score !== saved.score || draft.comment !== saved.comment;

  async function save() {
    const { kind, title, platform, finishedAt, status, coverUrl, coverFileId, coverThumbFileId } = game;
    const input = { kind, title, platform, finishedAt, status, hours: hoursDraft, coverUrl, coverFileId, coverThumbFileId };
    const invalidHours = hoursDirty ? validateGameInput(input).hours : undefined;
    setHoursError(invalidHours);
    if (invalidHours) {
      haptic.error();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (hoursDirty) await updateGame(game.id, input);
      if (ratingDirty) await setMyRating(game.id, draft);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const [reacting, setReacting] = useState(false);
  const canReact = theirs !== null && (theirs.score !== null || theirs.comment !== null);

  async function react(reaction: Reaction) {
    setReacting(true);
    haptic.select();
    try {
      // Tapping the selected emoji again removes it.
      await setReaction(game.id, theirs?.reaction === reaction ? null : reaction);
    } catch (e) {
      haptic.error();
      await alertDialog(errorMessage(e));
    } finally {
      setReacting(false);
    }
  }

  async function remove() {
    haptic.warning();
    const ok = await confirmDialog(`Удалить «${game.title}» вместе с оценками? Это нельзя отменить.`);
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteGame(game.id);
      haptic.success();
      back();
    } catch (e) {
      haptic.error();
      setDeleting(false);
      await alertDialog(errorMessage(e));
    }
  }

  const author = game.createdBy === session.me.id ? 'вы' : session.partner.name;

  return (
    <Screen
      onBack={back}
      mainButton={
        ratingDirty || hoursDirty
          ? { text: hoursDirty ? 'Сохранить' : 'Сохранить оценку', onClick: save, loading: saving }
          : null
      }
    >
      <div className="details-hero">
        <Cover game={game} variant="full" />
        <div className="details-head">
          <h1 className="details-title">{game.title}</h1>
          <div className="details-meta">
            {game.kind !== 'game' && <span>{KIND_LABELS[game.kind]}</span>}
            {game.platform && <span>{game.platform}</span>}
            <span className={`status status-${game.status}`}>{statusLabel(game)}</span>
          </div>
          <div className="details-meta hint">
            {game.status !== 'planned' && <span>{formatDate(game.finishedAt)}</span>}
            {hasHours && game.hours !== null && <span>{formatHours(game.hours)}</span>}
          </div>
        </div>
      </div>

      {hasHours && (
        <Section>
          <label className="field">
            <span className="field-label">Сколько часов наиграли</span>
            <input
              className="input"
              inputMode="decimal"
              enterKeyHint="done"
              placeholder="Например, 40"
              value={hours}
              disabled={saving}
              onChange={(e) => {
                setHours(e.target.value);
                setHoursError(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            <FieldError message={hoursError} />
          </label>
        </Section>
      )}

      <FieldError message={error ?? undefined} />

      <Section title="Оценки">
        <div className="avg-row">
          <span>Средняя</span>
          <ScoreBadge score={averageScore(game)} average size="lg" />
        </div>

        <div className="rating-block">
          <div className="rating-head">
            <span className="rating-name">Моя оценка</span>
            <ScoreBadge score={score} />
          </div>
          <ScoreInput value={score} onChange={setScore} disabled={saving} />
          <textarea
            className="input textarea"
            placeholder="Мой комментарий (необязательно)"
            value={comment}
            maxLength={LIMITS.comment}
            rows={3}
            disabled={saving}
            onChange={(e) => setComment(e.target.value)}
          />
          {mine?.reaction && (
            <p className="reaction-received hint">
              Реакция ({session.partner.name}): <span aria-hidden="true">{mine.reaction}</span>
            </p>
          )}
        </div>

        <div className="rating-block">
          <div className="rating-head">
            <span className="rating-name">{session.partner.name}</span>
            <ScoreBadge score={theirs?.score ?? null} />
          </div>
          {theirs?.comment ? (
            <p className="rating-comment">{theirs.comment}</p>
          ) : (
            <p className="hint">{theirs?.score != null ? 'Без комментария' : 'Ещё не оценил(а)'}</p>
          )}
          {canReact && (
            <div className="reactions" role="group" aria-label="Моя реакция">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`reaction-option${theirs?.reaction === r ? ' selected' : ''}`}
                  aria-pressed={theirs?.reaction === r}
                  disabled={reacting}
                  onClick={() => void react(r)}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section>
        <div className="actions">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => push({ name: 'form', id: game.id, section: sectionOf(game.kind) })}
          >
            Редактировать
          </button>
          <button
            type="button"
            className="btn btn-destructive btn-block"
            onClick={remove}
            disabled={deleting}
          >
            {deleting ? 'Удаляем…' : 'Удалить'}
          </button>
        </div>
      </Section>

      <p className="footnote hint">
        Добавил(а): {author} · {formatTimestamp(game.createdAt)}
        {game.updatedAt !== game.createdAt && <> · изменено {formatTimestamp(game.updatedAt)}</>}
      </p>
    </Screen>
  );
}
